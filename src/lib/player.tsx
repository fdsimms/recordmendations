/**
 * Our own audio player, for an episode with an audio file. One player for the whole app, above the
 * router, so an episode keeps playing as you move between screens (the mini player, MiniPlayer.tsx)
 * and, with the screen locked, from the lock screen's own controls. An embedded service player
 * (EmbedPlayer.tsx) is a web page and is not part of this. Where an episode was left is kept per
 * recording (position.ts).
 */
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef } from 'react';
import { ranOut } from '../../shared/tape';
import { played, standing } from '../../shared/upNext';
import { stopAppleMusic } from './appleMusic';
import { useAppleNowPlaying, useAppleStarting } from './appleNowPlaying';
import { forgetPosition, SAVE_EVERY, savedPosition, savePosition } from './position';
import { pickEnded, useUpNext } from './upNextStore';

export interface PlayerTrack {
  /** The recording it belongs to, so its screen knows whether this is the one playing. */
  recId: string;
  url: string;
  title: string;
  artist: string;
  artworkUrl: string | null;
}

interface PlayerState {
  track: PlayerTrack | null;
  playing: boolean;
  /** Started, but nothing is heard yet: the episode is still on its way. */
  waiting: boolean;
  /** Seconds. */
  position: number;
  duration: number;
  rate: number;
  /**
   * Start this episode, picking up where it was left, or at `startAt` seconds when given (a moment
   * someone pinned, a line of the transcript). Pass the one already loaded to just play it.
   */
  load(track: PlayerTrack, startAt?: number): void;
  toggle(): void;
  pause(): void;
  skip(seconds: number): void;
  seek(seconds: number): void;
  setRate(rate: number): void;
  /** Stop and take it off the lock screen and out of the mini player. */
  stop(): void;
}

const Ctx = createContext<PlayerState | null>(null);

/** An episode that hasn't started by now isn't going to, so nothing keeps saying it's on its way. */
const GIVE_UP_MS = 20_000;

export const RATES = [1, 1.25, 1.5, 2, 0.75];

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const player = useAudioPlayer(null, { updateInterval: 500 });
  const status = useAudioPlayerStatus(player);
  const [track, setTrack] = React.useState<PlayerTrack | null>(null);
  const [rate, setRateState] = React.useState(1);
  // An episode was picked and hasn't been heard yet.
  const [starting, setStarting] = React.useState(false);
  // An episode picked and not in the player yet, with the place asked for: null is where it was left.
  const opening = useRef<{ at: number | null } | null>(null);
  // What to seek to once the file has loaded, and the last position written down.
  const pendingSeek = useRef<number | null>(null);
  const savedAt = useRef(0);
  // This episode has been heard. The last one's ending can still be reported once the next has been picked, and that isn't this one's.
  const heard = useRef(false);
  const trackRef = useRef<PlayerTrack | null>(null);
  trackRef.current = track;

  useEffect(() => {
    // Lock screen controls only attach when this isn't mixed with other audio.
    void setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' }).catch(() => undefined);
  }, []);

  useEffect(() => {
    // Asked of the player itself: the web's status says loaded before there's any file, and a second episode's never changes.
    if (pendingSeek.current !== null && player.isLoaded) {
      const to = pendingSeek.current;
      pendingSeek.current = null;
      if (to > 0) void player.seekTo(to).catch(() => undefined);
    }
  }, [status, player]);

  useEffect(() => {
    // Until the new file is in the player, this is still about the episode before it.
    if (opening.current) return;
    // A browser says it's playing as soon as it's asked, before there's anything to hear.
    if (status.error || (status.playing && player.isLoaded)) setStarting(false);
  }, [status, player]);
  useEffect(() => {
    if (!starting) return;
    const t = setTimeout(() => setStarting(false), GIVE_UP_MS);
    return () => clearTimeout(t);
  }, [starting, track]);

  const stop = useCallback(() => {
    const t = trackRef.current;
    // Played to the end, or all but: next time it starts at the beginning.
    if (t && ranOut(player.currentTime, player.duration)) forgetPosition(t.recId);
    else if (t && player.currentTime > 0) savePosition(t.recId, player.currentTime);
    try {
      player.pause();
      player.clearLockScreenControls();
    } catch {
      // Not supported here (the web): there is no lock screen to clear.
    }
    opening.current = null;
    pendingSeek.current = null;
    setStarting(false);
    setTrack(null);
  }, [player]);

  // Write the position down every few seconds, and forget it when the episode ends.
  useEffect(() => {
    const t = trackRef.current;
    if (!t) return;
    if (status.didJustFinish) {
      if (!heard.current) return;
      stop();
      // After `stop`, which writes down where it is.
      forgetPosition(t.recId);
      pickEnded(played(t));
      return;
    }
    if (status.playing && !opening.current) heard.current = true;
    if (status.playing && Math.abs(status.currentTime - savedAt.current) >= SAVE_EVERY) {
      savedAt.current = status.currentTime;
      savePosition(t.recId, status.currentTime);
    }
  }, [status.currentTime, status.playing, status.didJustFinish, stop]);

  const load = useCallback(
    (next: PlayerTrack, startAt?: number) => {
      const current = trackRef.current;
      if (current && current.recId === next.recId && current.url === next.url) {
        const at = startAt === undefined ? null : Math.max(0, startAt);
        // Still loading: it starts at the place asked for last.
        if (opening.current) {
          opening.current.at = at ?? opening.current.at;
          return;
        }
        if (at !== null && pendingSeek.current !== null) pendingSeek.current = at;
        else if (at !== null) void player.seekTo(at).catch(() => undefined);
        player.play();
        return;
      }
      // One thing plays at a time: an album playing through Apple Music stops for the episode.
      stopAppleMusic();
      setTrack(next);
      setStarting(true);
      savedAt.current = 0;
      heard.current = false;
      const picked = { at: startAt ?? null };
      opening.current = picked;
      void (async () => {
        const saved = await savedPosition(next.recId);
        // The person may have picked another episode while that was read, or closed this one.
        if (opening.current !== picked) return;
        opening.current = null;
        pendingSeek.current = picked.at ?? saved;
        player.replace(next.url);
        player.playbackRate = rate;
        player.play();
        try {
          player.setActiveForLockScreen(true, { title: next.title, artist: next.artist, artworkUrl: next.artworkUrl ?? undefined });
        } catch {
          // The web has no lock screen.
        }
      })();
    },
    [player, rate],
  );

  const toggle = useCallback(() => {
    if (player.playing) player.pause();
    else player.play();
  }, [player]);

  const pause = useCallback(() => {
    setStarting(false);
    player.pause();
  }, [player]);

  const seek = useCallback(
    (seconds: number) => {
      const max = player.duration > 0 ? player.duration : Infinity;
      void player.seekTo(Math.min(Math.max(0, seconds), max)).catch(() => undefined);
    },
    [player],
  );

  const skip = useCallback((seconds: number) => seek(player.currentTime + seconds), [player, seek]);

  const setRate = useCallback(
    (next: number) => {
      setRateState(next);
      player.playbackRate = next;
    },
    [player],
  );

  // The phone also says when one that was playing has run out of what it had and waits for more.
  const waiting = !!track && (starting || (!status.playing && status.timeControlStatus === 'waitingToPlayAtSpecifiedRate'));
  const value = useMemo<PlayerState>(
    () => ({ track, playing: status.playing, waiting, position: status.currentTime, duration: status.duration, rate, load, toggle, pause, skip, seek, setRate, stop }),
    [track, status.playing, waiting, status.currentTime, status.duration, rate, load, toggle, pause, skip, seek, setRate, stop],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePlayer(): PlayerState {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePlayer needs a PlayerProvider');
  return v;
}

/** What the bar has in it: the pick that's on or on its way, or the one standing ready to be played, and what's after it. */
export function useBar() {
  const v = useContext(Ctx);
  const now = useAppleNowPlaying();
  const starting = useAppleStarting();
  const { items, watching } = useUpNext();
  const on = v?.track ?? now ?? starting;
  return { on, starting: v?.track ? null : starting, ...standing(items, on?.recId ?? null, watching) };
}

/** Extra room a page leaves at the bottom while the mini player is showing. */
export function useMiniPlayerInset(): number {
  const { on, ready, next } = useBar();
  if (!on && !ready) return 0;
  return MINI_PLAYER_HEIGHT + (next.length ? NEXT_LINE_HEIGHT : 0) + 8;
}

export const MINI_PLAYER_HEIGHT = 60;
/** The line on top of the bar that says what's next. */
export const NEXT_LINE_HEIGHT = 40;
