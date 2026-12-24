/**
 * The tape deck's moving parts, over the app's own player (src/lib/player.tsx). Turning a reel or
 * holding a key moves the tape with the sound off, and it plays on from there when you let go; the
 * lock screen's buttons move it too. shared/tape.ts has the rules, and this carries them out.
 */
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Easing, type SharedValue, useFrameCallback, useSharedValue, withTiming } from 'react-native-reanimated';
import { placeIn, ranOut, reelsAt, secondsTurned, windSpeed } from '../../../shared/tape';
import { thump } from '../../lib/haptics';
import { type PlayerTrack, usePlayer } from '../../lib/player';
import { savedPosition } from '../../lib/position';
import { usePlace } from '../../lib/usePlace';
import { useReduceMotion } from '../../lib/useReduceMotion';
import { tap } from '../kit';

/** The page has slid in by now, and the tape has dropped into the deck. */
const OPENED_MS = 450;
const DROP_MS = 520;
/** A held key moves the tape this often. */
const WIND_MS = 60;
/** What the player says this soon after being told something can be from before it. */
const STALE_MS = 1200;
/** How long Play stays down for an episode that never starts. */
const GIVE_UP_MS = 20_000;
/** A reel's speed while it plays, in radians a second. */
const PLAYING = 1.5;
/** A tick is felt this often as a reel is turned, in seconds of tape. */
const TICK = 5;

export interface Tape {
  t: number;
  /** Seconds, or 0 until it's known. */
  length: number;
  /** Play is down. */
  on: boolean;
  /** A hand is turning a reel or moving along the line. */
  held: boolean;
  winding: -1 | 0 | 1;
  /** It has played through. */
  ended: boolean;
  /** 1 with the cassette above the deck, 0 with it in. */
  out: SharedValue<number>;
  /** How far round each reel is, in radians. */
  reels: [SharedValue<number>, SharedValue<number>];
  toggle: () => void;
  skip: (seconds: number) => void;
  goTo: (t: number) => void;
  wind: (way: -1 | 1) => void;
  grab: () => void;
  turn: (radians: number) => void;
  drag: (t: number) => void;
  letGo: () => void;
}

export function useTape(track: PlayerTrack, knownLength: number, startOnOpen: boolean): Tape {
  const p = usePlayer();
  const calm = useReduceMotion() === true;
  const mine = p.track?.recId === track.recId && p.track.url === track.url;
  const [left, setLeft] = useState(0);
  const [on, setOn] = useState(mine && p.playing);
  const [hand, setHand] = useState<'held' | -1 | 1 | null>(null);
  const [ended, setEnded] = useState(false);
  const [, settle] = useState(0);
  const length = mine && p.duration > 0 ? p.duration : knownLength;
  const place = usePlace(ended ? length : mine ? p.position : left, mine && p.playing);

  /** What Play was last told, until the player says the same. */
  const told = useRef<{ on: boolean; since: number; until: number } | null>(null);
  /** It was playing when a hand took it, so it plays again when they let go. */
  const resume = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const live = useRef({ t: 0, length, mine, playing: false });
  live.current = { ...live.current, length, mine, playing: mine && p.playing };
  if (!hand) live.current.t = place.t;

  const tell = (to: boolean, wait = STALE_MS) => {
    told.current = { on: to, since: Date.now(), until: Date.now() + wait };
    setOn(to);
  };
  const playFrom = (t: number | undefined) => {
    setEnded(false);
    tell(true, live.current.mine ? STALE_MS * 2 : GIVE_UP_MS);
    if (t !== undefined) place.ask(t);
    p.load(track, t);
  };
  /** Moves the tape there, playing or not. */
  const goTo = (to: number, play = on) => {
    const t = placeIn(to, live.current.length);
    if (play) return playFrom(t);
    setEnded(false);
    if (live.current.mine) {
      p.seek(t);
      place.ask(t);
    } else place.move(t);
  };

  const { playing } = p;
  const now = mine && playing;
  useEffect(() => {
    if (hand) return;
    const w = told.current;
    const wait = w ? (w.on === now ? w.since + STALE_MS : w.until) - Date.now() : 0;
    if (wait > 0) {
      const h = setTimeout(() => settle((n) => n + 1), wait + 20);
      return () => clearTimeout(h);
    }
    told.current = null;
    setOn(now);
  });

  // The player lets go of an episode when it ends, or when something else plays.
  const seen = useRef({ t: 0, length: 0 });
  if (mine) seen.current = { t: p.position, length: p.duration };
  const had = useRef(mine);
  useEffect(() => {
    if (had.current && !mine) {
      told.current = null;
      const over = ranOut(seen.current.t, seen.current.length);
      setEnded(over);
      setLeft(over ? 0 : seen.current.t);
      if (over) place.ask(knownLength);
    }
    had.current = mine;
  }, [mine]);

  // Not playing yet: it shows where it was left.
  useEffect(() => {
    if (mine) return;
    let here = true;
    void savedPosition(track.recId).then((t) => here && setLeft(t));
    return () => {
      here = false;
    };
  }, [track.recId]);

  // ==== Putting it in ====

  const out = useSharedValue(startOnOpen && !calm ? 1 : 0);
  const pending = useRef(startOnOpen);
  useEffect(() => {
    if (!startOnOpen) return;
    const ms = calm ? 0 : DROP_MS;
    const start = () => {
      if (!pending.current) return;
      pending.current = false;
      // On the web the press that opened this has started it already, and a browser refuses anything later.
      if (!live.current.mine && Platform.OS !== 'web') playFrom(undefined);
    };
    const falls = setTimeout(() => (out.value = withTiming(0, { duration: ms, easing: Easing.out(Easing.back(1.1)) })), OPENED_MS);
    const lands = setTimeout(() => {
      thump();
      start();
    }, OPENED_MS + ms);
    return () => {
      clearTimeout(falls);
      clearTimeout(lands);
      // Closed before it landed: it was asked to play, so it does.
      start();
    };
  }, []);

  // ==== The hand ====

  const take = (how: 'held' | -1 | 1) => {
    pending.current = false;
    out.value = 0;
    resume.current = on;
    if (live.current.playing) p.pause();
    setEnded(false);
    setHand(how);
  };
  const stopWinding = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stopWinding, []);
  const move = (to: number) => {
    const t = placeIn(to, live.current.length);
    live.current.t = t;
    place.move(t);
    return t;
  };

  // ==== The reels ====

  const a = useSharedValue(0);
  const b = useSharedValue(0);
  /** How fast they should be going and how fast they are, and each one's share: the emptier reel goes round faster. */
  const target = useSharedValue(0);
  const speed = useSharedValue(0);
  const [full, bare] = [reelsAt(0, 1)[0], reelsAt(1, 1)[0]];
  const [leftReel, rightReel] = reelsAt(place.t, length);
  const share = (radius: number) => 1.35 - (0.6 * (radius - bare)) / (full - bare);
  const shareA = useSharedValue(1);
  const shareB = useSharedValue(1);
  const goal = calm || hand === 'held' ? 0 : hand ? hand * 16 : on ? PLAYING * p.rate : 0;
  useEffect(() => {
    target.value = goal;
    shareA.value = share(leftReel);
    shareB.value = share(rightReel);
  }, [goal, leftReel, rightReel]);
  const frame = useFrameCallback((f) => {
    const dt = Math.min(50, f.timeSincePreviousFrame ?? 16) / 1000;
    speed.value += (target.value - speed.value) * Math.min(1, dt * 9);
    a.value += speed.value * shareA.value * dt;
    b.value += speed.value * shareB.value * dt;
  }, false);
  useEffect(() => {
    if (goal) {
      frame.setActive(true);
      return;
    }
    // Long enough to run down.
    const t = setTimeout(() => frame.setActive(false), 700);
    return () => clearTimeout(t);
  }, [goal, frame]);

  return {
    t: place.t,
    length,
    on,
    held: hand === 'held',
    winding: hand === 'held' || !hand ? 0 : hand,
    ended,
    out,
    reels: [a, b],
    toggle: () => {
      pending.current = false;
      out.value = 0;
      if (ended) return playFrom(0);
      if (!on) return playFrom(mine && Math.abs(place.t - p.position) < 1 ? undefined : place.t);
      p.pause();
      tell(false);
    },
    skip: (seconds) => goTo(place.t + seconds),
    goTo: (t) => goTo(t, true),
    wind: (way) => {
      take(way);
      const since = Date.now();
      let was = since;
      stopWinding();
      timer.current = setInterval(() => {
        const at = Date.now();
        move(live.current.t + (way * windSpeed((at - since) / 1000, live.current.length) * (at - was)) / 1000);
        was = at;
      }, WIND_MS);
    },
    grab: () => take('held'),
    turn: (radians) => {
      a.value += radians;
      b.value += radians;
      const was = live.current.t;
      if (Math.floor(move(was + secondsTurned(radians)) / TICK) !== Math.floor(was / TICK)) tap();
    },
    drag: move,
    letGo: () => {
      stopWinding();
      setHand(null);
      goTo(live.current.t, resume.current);
    },
  };
}
