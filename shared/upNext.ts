/**
 * Up next: the picks a person has lined up to listen to, one after another. This decides what's in the
 * list, how each pick plays for them, and what has happened when the music moves by itself (Apple Music
 * went on to the next album, or came to the end). Pure, so it's tested; src/lib/upNext.tsx carries it out.
 */
import { appleAlbumId, applePlayback, type MusicAccess, sameTitle } from './appleMusic.ts';
import { playerFor, youtubeId } from './embed.ts';
import type { Album, Me } from './types.ts';

/** One pick in the list, with only what it takes to show it and start it. */
export interface UpNextPick extends Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links'> {
  recId: string;
  /** An album's last song, when its songs are known: that's how its end is told from the end of any other song. */
  lastSong?: string;
}

/** An album as Apple Music plays it, and the pick it's for. */
export interface AppleAlbum extends Pick<UpNextPick, 'recId' | 'title' | 'artist' | 'artworkUrl' | 'lastSong'> {
  albumId: string;
}

/** One that has played, for "Just played". `apple` is there when going back to it from the next album can happen. */
export interface PlayedPick extends Pick<UpNextPick, 'recId' | 'title' | 'artist' | 'artworkUrl'> {
  apple?: AppleAlbum;
}

export interface UpNextList {
  items: UpNextPick[];
  /** The latest first. */
  played: PlayedPick[];
}

export const EMPTY: UpNextList = { items: [], played: [] };

/** How many "Just played" keeps. */
export const PLAYED_MAX = 10;
/** How many albums Apple Music is given ahead of time. Each one is looked up first, and this many already last for hours. */
export const AHEAD_MAX = 5;

export const pickOf = (recId: string, album: Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl' | 'links'> & Partial<Pick<Album, 'tracks'>>): UpNextPick => ({
  recId,
  kind: album.kind,
  title: album.title,
  artist: album.artist,
  artworkUrl: album.artworkUrl,
  links: album.links,
  lastSong: album.tracks?.at(-1)?.title,
});

// ==== How a pick plays ====

export type Way =
  /** In the app's own player. */
  | { by: 'episode'; url: string }
  /** In the app, through Apple Music. */
  | { by: 'album'; albumId: string }
  /** Only where a button here can't start it: on the TV, in a service's own player, or in another app. It waits for the person. */
  | { by: 'you'; to: 'watch' | 'hear' | 'open' };

type Services = Pick<Me, 'service' | 'podcastService'>;

/** The album's Apple Music id when it plays in the app through Apple Music for this person, else null. */
export function nativeAlbumId(album: Pick<Album, 'kind' | 'links'>, me: Services, access: MusicAccess): string | null {
  const player = playerFor(album, me);
  if (album.kind !== 'album' || player?.type !== 'embed' || player.source !== 'Apple Music') return null;
  const id = appleAlbumId(album.links.appleMusic);
  return applePlayback(id, access) === 'native' ? id : null;
}

export function wayToPlay(pick: Pick<Album, 'kind' | 'links'>, me: Services, access: MusicAccess): Way {
  const albumId = nativeAlbumId(pick, me, access);
  if (albumId) return { by: 'album', albumId };
  const player = playerFor(pick, me);
  if (player?.type === 'audio') return { by: 'episode', url: player.url };
  if (!player) return { by: 'you', to: 'open' };
  return { by: 'you', to: youtubeId(pick) ? 'watch' : 'hear' };
}

/** What the bar and the list say about one that's waiting for them. */
export const waitingLine = (way: Way, artist: string) => (way.by === 'you' ? `Press play to ${way.to} it` : artist);

// ==== The list ====

/** Adds the ones that aren't in it or playing already, at the end. */
export function addPicks(list: UpNextList, picks: UpNextPick[], onId: string | null): { list: UpNextList; added: UpNextPick[] } {
  const has = new Set([onId, ...list.items.map((p) => p.recId)]);
  const added = picks.filter((p) => !has.has(p.recId) && has.add(p.recId));
  return { list: added.length ? { ...list, items: [...list.items, ...added] } : list, added };
}

export const without = (list: UpNextList, recId: string): UpNextList => (list.items.some((p) => p.recId === recId) ? { ...list, items: list.items.filter((p) => p.recId !== recId) } : list);

/** Moves one up or down. The one at the top or the bottom stays where it is. */
export function movePick(list: UpNextList, recId: string, by: number): UpNextList {
  const from = list.items.findIndex((p) => p.recId === recId);
  const to = Math.max(0, Math.min(list.items.length - 1, from + by));
  if (from < 0 || from === to) return list;
  const items = [...list.items];
  items.splice(to, 0, ...items.splice(from, 1));
  return { ...list, items };
}

/** These have played, in this order. */
export function havePlayed(list: UpNextList, picks: PlayedPick[]): UpNextList {
  if (!picks.length) return list;
  const latest = [...picks].reverse();
  const ids = new Set(latest.map((p) => p.recId));
  return { ...list, played: [...latest, ...list.played.filter((p) => !ids.has(p.recId))].slice(0, PLAYED_MAX) };
}

/** What's on or about to be, and what comes after it. With nothing on, the first one stands ready, waiting for play. */
export function standing(items: UpNextPick[], onId: string | null, watching: boolean): { ready: UpNextPick | null; next: UpNextPick[] } {
  const next = items.filter((p) => p.recId !== onId);
  if (onId || watching) return { ready: null, next };
  return { ready: next[0] ?? null, next: next.slice(1) };
}

// ==== Following Apple Music ====

/**
 * The albums Apple Music can go straight on to after the one that's on: the ones at the front of the
 * list, up to the first pick it can't play. Given to it ahead of time, so it carries on by itself with
 * the phone locked, when nothing here is running.
 */
export function albumsAhead(items: UpNextPick[], onAlbumId: string, me: Services, access: MusicAccess): string[] {
  const ids: string[] = [];
  for (const pick of items) {
    const id = nativeAlbumId(pick, me, access);
    // The same album twice in a row of them can't be told apart, so the second is started from here.
    if (!id || id === onAlbumId || ids.includes(id) || ids.length === AHEAD_MAX) break;
    ids.push(id);
  }
  return ids;
}

/** Where Apple Music's player is. `albumId` is '' when it has nothing. */
export interface AppleRead {
  albumId: string;
  playing: boolean;
  position: number;
  duration: number;
  title: string;
}

export type AppleStep =
  | { do: 'nothing' }
  /** It's on another album of ours: a later one, or back to the one before. */
  | { do: 'moved'; albumId: string }
  /** It has played everything it had. */
  | { do: 'ended' }
  /** It has nothing any more, and not because it got to the end. */
  | { do: 'gone' };

/** Stopping this near the end of a song is the end of it. The place is read twice a second, so it's never seen at the very end. */
const NEARLY = 5;
/** Back at the start of a song. */
const START = 2;

/**
 * What Apple Music has done since it was last heard playing (`was`). `before` and `after` are the albums
 * of ours it can be on instead: the ones just played, and the ones it was given ahead of time. `skipped`
 * is that the person just pressed Next, and `slept` that nothing here was running for a while, so the end
 * may have come and gone unseen.
 */
export function appleStep(
  on: Pick<AppleAlbum, 'albumId' | 'lastSong'>,
  was: AppleRead | null,
  now: AppleRead,
  { before, after, skipped, slept }: { before: string[]; after: string[]; skipped: boolean; slept: boolean },
): AppleStep {
  if (after.includes(now.albumId)) return { do: 'moved', albumId: now.albumId };
  const onLast = !!was && (!on.lastSong || sameTitle(was.title, on.lastSong));
  const nearly = !!was && was.duration > 0 && was.position >= was.duration - NEARLY;
  const over = slept || (onLast && (nearly || skipped));
  // Come to the end, it lets go of the album or goes back to the start of the first one it had, and stops there.
  const back = !now.playing && now.position < START;
  if (now.albumId === on.albumId) {
    const moved = !!was && (now.title !== was.title || now.position < was.position - 1);
    return { do: over && back && moved ? 'ended' : 'nothing' };
  }
  if (before.includes(now.albumId)) return over && back ? { do: 'ended' } : { do: 'moved', albumId: now.albumId };
  return { do: over && !!was ? 'ended' : 'gone' };
}

/** The list once Apple Music is on `albumId` instead of `on`, and the album it's on. Null when it isn't one of ours. */
export function followTo(list: UpNextList, on: AppleAlbum, albumId: string, known: (recId: string) => UpNextPick | undefined): { list: UpNextList; on: AppleAlbum } | null {
  const idOf = (p: UpNextPick) => appleAlbumId(p.links.appleMusic);
  const at = list.items.findIndex((p) => idOf(p) === albumId);
  if (at >= 0) {
    // Any before it played while nothing here was running.
    const past = list.items.slice(0, at).map((p) => played(p, idOf(p)));
    const pick = list.items[at];
    return { list: havePlayed({ ...list, items: list.items.slice(at + 1) }, [played(on, on.albumId), ...past]), on: appleAlbum(pick, albumId) };
  }
  const back = list.played.findIndex((p) => p.apple?.albumId === albumId);
  if (back < 0) return null;
  // The ones between were played after it, so they come round again, in the order they were in.
  const again = [on.recId, ...list.played.slice(0, back).map((p) => p.recId)].reverse().flatMap((id) => known(id) ?? []);
  return { list: { items: [...again, ...list.items], played: list.played.slice(back + 1) }, on: list.played[back].apple! };
}

export const appleAlbum = (p: Pick<UpNextPick, 'recId' | 'title' | 'artist' | 'artworkUrl' | 'lastSong'>, albumId: string): AppleAlbum => ({ recId: p.recId, albumId, title: p.title, artist: p.artist, artworkUrl: p.artworkUrl, lastSong: p.lastSong });

/** What "Just played" keeps of one. */
export const played = (p: Pick<UpNextPick, 'recId' | 'title' | 'artist' | 'artworkUrl' | 'lastSong'>, albumId?: string | null): PlayedPick => ({
  recId: p.recId,
  title: p.title,
  artist: p.artist,
  artworkUrl: p.artworkUrl,
  ...(albumId ? { apple: appleAlbum(p, albumId) } : {}),
});

// ==== What it says ====

/** That some were left out for still being wrapped, naming who they're from and nothing else. Undefined when none were. */
export function wrappedLine(from: string[]): string | undefined {
  if (!from.length) return undefined;
  const names = [...new Set(from)];
  if (from.length === 1) return `The one from ${names[0]} is still wrapped, so it isn't included.`;
  if (names.length === 1) return `The ${from.length} from ${names[0]} are still wrapped, so they aren't included.`;
  if (names.length === 2) return `The ones from ${names[0]} and ${names[1]} are still wrapped, so they aren't included.`;
  return `${from.length} are still wrapped, so they aren't included.`;
}
