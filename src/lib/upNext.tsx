/**
 * Up next, carried out: adding to it, starting what's in it, and going on to the next one when something
 * ends. shared/upNext.ts has the rules and src/lib/upNextStore.ts holds the list. Albums one after another
 * are given to Apple Music ahead of time (`queueAppleAlbums`), so they carry on with the phone locked; the
 * rest is started from here, which takes the app running. The list is kept on this device.
 */
import { router, usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { recPath } from '../../shared/recPath';
import type { RecDetail } from '../../shared/types';
import { addPicks, albumsAhead, appleAlbum, type AppleRead, appleStep, EMPTY, followTo, havePlayed, movePick, nativeAlbumId, pickOf, played, type UpNextPick, type Way, wayToPlay, without, wrappedLine } from '../../shared/upNext';
import { showToast } from '../ui/Toast';
import { ApiError, get } from './api';
import { justSkipped, playPickAlbum, queueAppleAlbums, readAppleMusic, stopAppleMusic, useAppleAccess } from './appleMusic';
import { setAppleNowPlaying, useAppleNowPlaying } from './appleNowPlaying';
import { setAppleRefused } from './appleRefused';
import { notify } from './confirm';
import { openDeck } from './pickPlay';
import { useBar, usePlayer } from './player';
import { useSession } from './session';
import { storage } from './storage';
import { changeUpNext, knownPick, onPickEnded, upNext, useUpNext } from './upNextStore';
import { wrapOn } from './wrapped';

export const UP_NEXT_PATH = '/up-next';
/** Not signed in, nothing plays here. */
const NOBODY = { service: 'spotify', podcastService: 'applePodcasts', recordPlayer: false } as const;

export function useUpNextActions() {
  const episode = usePlayer();
  const me = useSession().me ?? NOBODY;
  const access = useAppleAccess();
  const path = usePathname();
  const { on, ready, next } = useBar();
  const onId = on?.recId ?? null;

  const wayOf = (pick: UpNextPick): Way => wayToPlay(pick, me, access);
  /** To the pick's own page, where its player is. What opened over the pages closes on the way. */
  const toPage = (recId: string) => {
    if (path === `/rec/${recId}`) return;
    if (path === UP_NEXT_PATH || path.startsWith('/play/')) router.dismissTo(recPath(recId, 'player'));
    else router.push(recPath(recId, 'player'));
  };

  /** Starts a pick. `pressed` is that the person asked for this one: when it comes up by itself, one they have to press play on waits for them. */
  const start = async (pick: UpNextPick, pressed: boolean) => {
    const way = wayOf(pick);
    if (way.by === 'you') {
      if (!pressed) return;
      const tv = way.to === 'watch' && me.recordPlayer;
      // The TV stops what's on. A service's own player leaves it going until the person presses play there.
      changeUpNext((l) => havePlayed(without(l, pick.recId), [...(tv && on ? [played(on)] : []), played(pick)]));
      if (!tv) return toPage(pick.recId);
      if (path === UP_NEXT_PATH) router.back();
      openDeck('tv', pick.recId, true);
      return;
    }
    if (pressed && on) changeUpNext((l) => havePlayed(l, [played(on)]));
    if (way.by === 'episode') {
      episode.load({ recId: pick.recId, url: way.url, title: pick.title, artist: pick.artist, artworkUrl: pick.artworkUrl });
      return;
    }
    // One thing plays at a time: an episode in our own player stops for the album.
    episode.stop();
    try {
      await playPickAlbum(appleAlbum(pick, way.albumId));
    } catch {
      // It stays at the front of the list, ready to be tried again.
      if (!pressed) return showToast({ title: `Couldn't play ${pick.title}`, message: 'Press play to try it again.', tone: 'error', artworkUrl: pick.artworkUrl });
      setAppleRefused(way.albumId);
      notify("Couldn't play this album here", 'Playing it here needs an active Apple Music subscription. Its page has another player.');
      toPage(pick.recId);
    }
  };

  return {
    wayOf,
    start,
    add: (pick: UpNextPick) => {
      const after = next.at(-1) ?? on ?? ready;
      changeUpNext((l) => addPicks(l, [pick], onId).list);
      showToast({ title: 'Added to Up next', message: after ? `It plays after ${after.title}.` : 'Press play when you want to start.', artworkUrl: pick.artworkUrl, wide: pick.kind === 'video' });
    },
    /** Everything in "Still to listen", playing the first one if nothing is on. `wrappedFrom` is who the ones left out are from. */
    addAll: (picks: UpNextPick[], wrappedFrom: string[]) => {
      const { added } = addPicks(upNext(), picks, onId);
      const message = wrappedLine(wrappedFrom);
      if (!added.length) return showToast({ title: 'All of these are in Up next', message });
      changeUpNext((l) => addPicks(l, picks, onId).list);
      const starts = !on && !ready && wayOf(added[0]).by !== 'you';
      if (starts) void start(added[0], true);
      showToast({ title: starts ? `Playing all ${added.length}` : `Added ${added.length} to Up next`, message });
    },
    /** Past the one that's standing ready, without playing it. */
    skipReady: () => {
      if (!ready) return;
      changeUpNext((l) => without(l, ready.recId));
      if (next[0]) void start(next[0], false);
    },
    remove: (recId: string) => changeUpNext((l) => without(l, recId)),
    move: (recId: string, by: number) => changeUpNext((l) => movePick(l, recId, by)),
    /** Everything after the one that's on or standing ready. */
    clear: () => changeUpNext((l) => ({ ...l, items: l.items.filter((p) => !next.includes(p)) })),
  };
}

/** Apple Music is looked at this often. */
const LOOK_MS = 500;
/** Longer than this between two looks and the app wasn't running: the phone was locked, or another app was open. */
const SLEPT_MS = 5000;

/** Mounted once, in the root layout. Draws nothing. */
export function UpNextEngine() {
  const { status, me } = useSession();
  const access = useAppleAccess();
  const now = useAppleNowPlaying();
  const { on, starting } = useBar();
  const { items } = useUpNext();
  const actions = useUpNextActions();
  const latest = useRef({ actions, me, access });
  latest.current = { actions, me, access };

  useSavedList(status === 'signedIn' && !!me && !me.needsSetup, status === 'signedOut', starting ? null : (on?.recId ?? null));

  // Once it's on, it isn't next any more, wherever it was started from.
  const onId = starting ? null : on?.recId;
  useEffect(() => {
    if (onId) changeUpNext((l) => without(l, onId));
  }, [onId]);

  const goOn = () => {
    const first = upNext().items[0];
    if (first) void latest.current.actions.start(first, false);
  };

  useEffect(
    () =>
      onPickEnded((pick) => {
        if (pick) changeUpNext((l) => havePlayed(l, [pick]));
        goOn();
      }),
    [],
  );

  /** What Apple Music has been given to go on to. */
  const given = useRef<string[]>([]);
  const ahead = now && me ? albumsAhead(without({ items, played: [] }, now.recId).items, now.albumId, me, access).join() : '';
  useEffect(() => {
    given.current = [];
    if (!now) return;
    const ids = ahead ? ahead.split(',') : [];
    let here = true;
    void queueAppleAlbums(ids).then((queued) => {
      if (here) given.current = queued;
    });
    return () => {
      here = false;
    };
  }, [now, ahead]);

  // It goes on to the next album, or back to the last one, without being asked from here, and says nothing when it ends.
  useEffect(() => {
    if (!now) return;
    let was: AppleRead | null = null;
    let last = Date.now();
    let slept = false;
    let over = 0;
    const look = () => {
      const at = Date.now();
      if (at - last > SLEPT_MS) slept = true;
      last = at;
      const read = readAppleMusic();
      if (!read) return;
      const { items: next, played: past } = upNext();
      const { me: person, access: allowed } = latest.current;
      const step = appleStep(now, was, read, {
        before: past.flatMap((p) => p.apple?.albumId ?? []),
        after: person ? albumsAhead(next, now.albumId, person, allowed) : [],
        skipped: justSkipped(),
        slept,
      });
      // Seen twice, in case it was only between two songs, or taking in a change to what's next.
      if ((step.do === 'ended' || step.do === 'gone') && !slept && ++over < 2) return;
      if (step.do === 'ended') {
        // The ones it was given played too, while nothing here was running to see it.
        const ran = slept ? given.current : [];
        changeUpNext((l) => {
          const through = l.items.flatMap((p) => {
            const id = person && nativeAlbumId(p, person, allowed);
            return id && ran.includes(id) ? [played(p, id)] : [];
          });
          return havePlayed({ ...l, items: l.items.filter((p) => !through.some((t) => t.recId === p.recId)) }, [played(now, now.albumId), ...through]);
        });
        stopAppleMusic();
        // Ended a while ago: starting something the moment the phone is picked up would be a surprise. It stands ready instead.
        if (!slept) goOn();
        return;
      }
      // Something else took the player: drop the bar.
      if (step.do === 'gone') return stopAppleMusic();
      over = 0;
      slept = false;
      if (step.do === 'moved') {
        const there = followTo(upNext(), now, step.albumId, knownPick);
        if (!there) return stopAppleMusic();
        changeUpNext(() => there.list);
        setAppleNowPlaying(there.on);
        return;
      }
      if (read.playing) was = read;
    };
    look();
    const t = setInterval(look, LOOK_MS);
    return () => clearInterval(t);
  }, [now]);

  return null;
}

// ==== Kept on this device ====

const KEY = 'rec.upNext';

const idsIn = (saved: string | null): string[] => {
  try {
    const ids = JSON.parse(saved ?? '[]') as unknown;
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
};

/**
 * Keeps which picks are in the list, the one that's on first, so it's there the next time the app opens.
 * Only their ids: the picks are read again, so one that's been taken back or belongs to a club they left is gone.
 */
function useSavedList(ready: boolean, signedOut: boolean, onId: string | null) {
  const { items } = useUpNext();
  const [restored, setRestored] = useState(false);
  /** Ones that couldn't be read for now (no connection), kept for next time. */
  const missing = useRef<string[]>([]);

  useEffect(() => {
    if (!ready) return;
    let here = true;
    void (async () => {
      const ids = idsIn(await storage.get(KEY).catch(() => null));
      const lost: string[] = [];
      const picks = await Promise.all(
        ids.map(async (id) => {
          try {
            const rec = await get<RecDetail>(`/recs/${id}`);
            return rec.myDelivery && wrapOn(rec.myDelivery) ? [] : [pickOf(rec.id, rec.album)];
          } catch (e) {
            if (!(e instanceof ApiError) || e.status === 0 || e.status >= 500) lost.push(id);
            return [];
          }
        }),
      );
      if (!here) return;
      missing.current = lost;
      // Anything added while they were being read goes after them.
      changeUpNext((l) => addPicks({ ...l, items: picks.flat() }, l.items, null).list);
      setRestored(true);
    })();
    return () => {
      here = false;
    };
  }, [ready]);

  useEffect(() => {
    if (!restored) return;
    const ids = [...(onId && items.length ? [onId] : []), ...items.map((p) => p.recId), ...missing.current];
    void (ids.length ? storage.set(KEY, JSON.stringify(ids)) : storage.remove(KEY)).catch(() => undefined);
  }, [restored, items, onId]);

  useEffect(() => {
    if (!signedOut) return;
    setRestored(false);
    changeUpNext(() => EMPTY);
    void storage.remove(KEY).catch(() => undefined);
  }, [signedOut]);
}
