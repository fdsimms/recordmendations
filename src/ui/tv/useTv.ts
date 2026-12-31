/** The TV's switch and dial, over the page its picture comes from (TvScreen.tsx). Switched off, the video is paused and out of sight, and it's still there to switch back on. */
import type React from 'react';
import { useEffect, useRef, useState } from 'react';
import { type SharedValue, useSharedValue } from 'react-native-reanimated';
import { owedSeek, placeIn, secondsTurned } from '../../../shared/tape';
import type { TvNow, TvSays } from '../../../shared/tv';
import { stopAppleMusic } from '../../lib/appleMusic';
import { markPlayed } from '../../lib/played';
import { usePlayer } from '../../lib/player';
import { forgetPosition, SAVE_EVERY, savedPosition, savePosition } from '../../lib/position';
import { pickEnded, setWatching } from '../../lib/upNextStore';
import { usePlace } from '../../lib/usePlace';
import { tap } from '../kit';
import type { Remote } from './TvScreen';

/** The page has slid in by now. */
const OPENED_MS = 450;
/** The picture follows the dial this often. */
const FOLLOW_MS = 250;
/** A tick is felt this often as the dial turns, in seconds of video. */
const TICK = 5;

export interface Tv {
  on: boolean;
  t: number;
  /** Seconds, or 0 until it's known. */
  length: number;
  ended: boolean;
  /** YouTube won't play it here. */
  failed: boolean;
  /** Where the picture starts, once it has been switched on. Null before that, when there's nothing to load. */
  from: number | null;
  /** Goes up each time the picture has to load again. */
  tries: number;
  remote: React.RefObject<Remote | null>;
  /** How far round the dial is, in radians. */
  dial: SharedValue<number>;
  hear: (said: TvSays) => void;
  toggle: () => void;
  skip: (seconds: number) => void;
  grab: () => void;
  turn: (radians: number) => void;
  letGo: () => void;
}

const NOTHING: TvNow = { playing: false, t: 0, length: 0, ended: false };

export function useTv(recId: string, startOnOpen: boolean): Tv {
  const p = usePlayer();
  const [now, setNow] = useState(NOTHING);
  const [on, setOn] = useState(false);
  const [ended, setEnded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [from, setFrom] = useState<number | null>(null);
  const [tries, setTries] = useState(0);
  const [left, setLeft] = useState(0);
  const remote = useRef<Remote | null>(null);
  const place = usePlace(now.length ? now.t : left, now.playing);
  const live = useRef({ t: 0, now: NOTHING, on: false, held: false, started: false, sent: 0, loading: false, asked: null as number | null });
  live.current.on = on;
  if (!live.current.held) live.current.t = place.t;
  const dial = useSharedValue(0);

  const switchOn = (at?: number) => {
    // One thing plays at a time.
    if (p.track) p.stop();
    stopAppleMusic();
    markPlayed(recId);
    setOn(true);
    setEnded(false);
    if (!live.current.started || failed) {
      live.current.started = true;
      // Until the page speaks it can't be steered, so where the dial goes meanwhile is kept for it.
      live.current.loading = true;
      live.current.asked = null;
      setFailed(false);
      setTries((n) => n + 1);
      setFrom(at ?? place.t);
      return;
    }
    if (at !== undefined) {
      remote.current?.seek(at, true);
      place.ask(at);
    }
    remote.current?.play();
  };
  const switchOff = () => {
    remote.current?.pause();
    setOn(false);
  };

  const saved = useRef(0);
  const hear = (said: TvSays) => {
    if ('failed' in said) {
      setFailed(true);
      setOn(false);
      return;
    }
    if (live.current.loading) {
      live.current.loading = false;
      const to = owedSeek(live.current.asked, said.now.t);
      if (to !== null) {
        remote.current?.seek(to, !live.current.held);
        if (!live.current.held) place.ask(to);
      }
    }
    const was = live.current.now;
    live.current.now = said.now;
    setNow(said.now);
    // Switched off before the page was there to be told.
    if (said.now.playing && !live.current.on) remote.current?.pause();
    if (said.now.ended && !was.ended) {
      forgetPosition(recId);
      setOn(false);
      setEnded(true);
      pickEnded(null);
    } else if (said.now.playing && Math.abs(said.now.t - saved.current) >= SAVE_EVERY) {
      saved.current = said.now.t;
      savePosition(recId, said.now.t);
    }
  };

  // While it's on, it's what's playing.
  useEffect(() => {
    if (!on) return;
    setWatching(true);
    return () => setWatching(false);
  }, [on]);

  // Where it was left has to be known before the picture loads.
  useEffect(() => {
    let here = true;
    let h: ReturnType<typeof setTimeout>;
    void savedPosition(recId).then((t) => {
      if (!here) return;
      setLeft(t);
      if (startOnOpen) h = setTimeout(() => !live.current.started && switchOn(t), OPENED_MS);
    });
    return () => {
      here = false;
      clearTimeout(h);
    };
  }, [recId]);

  const move = (to: number) => {
    const t = placeIn(to, now.length);
    live.current.t = t;
    if (live.current.loading) live.current.asked = t;
    place.move(t);
    return t;
  };
  const letGo = () => {
    live.current.held = false;
    const { t } = live.current;
    remote.current?.seek(t, true);
    remote.current?.play();
    place.ask(t);
  };
  const grab = () => {
    live.current.held = true;
    if (!on) switchOn(ended ? 0 : undefined);
    if (ended) move(0);
  };

  return {
    on,
    t: place.t,
    length: now.length,
    ended,
    failed,
    from,
    tries,
    remote,
    dial,
    hear,
    toggle: () => (on ? switchOff() : switchOn(ended ? 0 : undefined)),
    skip: (seconds) => {
      grab();
      dial.value += (seconds / 60) * 2 * Math.PI;
      move(live.current.t + seconds);
      letGo();
    },
    grab,
    turn: (radians) => {
      dial.value += radians;
      const was = live.current.t;
      const t = move(was + secondsTurned(radians));
      if (Math.floor(t / TICK) !== Math.floor(was / TICK)) tap();
      if (Date.now() - live.current.sent < FOLLOW_MS) return;
      live.current.sent = Date.now();
      remote.current?.seek(t, false);
    },
    letGo,
  };
}
