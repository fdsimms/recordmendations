/**
 * Reading what someone has been playing in Apple Music. The phone asks Apple for it through
 * MusicKit (modules/apple-music), which hands back Apple's JSON untouched; this file turns that
 * into albums, and the server uses `cleanListening` on whatever a phone sends it, so what's stored
 * never depends on the app being honest. No dependencies: the app and the server both import it.
 */
import { parseMusicLink } from './links.ts';
import type { ListeningAlbum } from './types.ts';

/** How many albums are kept and shown: enough to pick from, few enough to take in at a glance. */
export const LISTENING_MAX = 12;

/** How long a phone's last report counts. Older than this, nobody sees it, so a person who stopped playing stops being shown. */
export const LISTENING_FRESH_DAYS = 30;

/** The two Apple Music API paths the phone asks for. Heavy rotation is Apple's own "what you keep coming back to". */
export const HEAVY_ROTATION_PATH = '/v1/me/history/heavy-rotation?limit=20';
export const RECENT_PLAYED_PATH = '/v1/me/recent/played?types=albums&limit=10';

const TITLE_MAX = 200;
const URL_MAX = 300;

/** Apple's artwork is a template with `{w}x{h}` in it; this fills in the size. */
export function artworkAt(template: unknown, size = 300): string | null {
  if (typeof template !== 'string' || template.length > URL_MAX * 2) return null;
  const url = template.replace('{w}', String(size)).replace('{h}', String(size)).replace('{f}', 'jpg');
  return url.startsWith('https://') && url.length <= URL_MAX ? url : null;
}

/** The albums in one reply from Apple's API. Playlists, stations and anything unreadable are skipped. */
export function appleAlbumsFrom(json: string): ListeningAlbum[] {
  let body: unknown;
  try {
    body = JSON.parse(json);
  } catch {
    return [];
  }
  const data = (body as { data?: unknown })?.data;
  if (!Array.isArray(data)) return [];
  const out: ListeningAlbum[] = [];
  for (const item of data) {
    const r = item as { id?: unknown; type?: unknown; attributes?: { name?: unknown; artistName?: unknown; artwork?: { url?: unknown } } };
    if (r?.type !== 'albums' || typeof r.id !== 'string' || !/^\d{1,20}$/.test(r.id)) continue;
    const title = typeof r.attributes?.name === 'string' ? r.attributes.name.trim().slice(0, TITLE_MAX) : '';
    if (!title) continue;
    const artist = typeof r.attributes?.artistName === 'string' ? r.attributes.artistName.trim().slice(0, TITLE_MAX) : '';
    out.push({ appleId: r.id, title, artist, artworkUrl: artworkAt(r.attributes?.artwork?.url) });
  }
  return out;
}

/** Lists joined in order, each album once (the first list wins), and at most `max`. */
export function mergeAlbums(lists: ListeningAlbum[][], max = LISTENING_MAX): ListeningAlbum[] {
  const seen = new Set<string>();
  const out: ListeningAlbum[] = [];
  for (const a of lists.flat()) {
    if (seen.has(a.appleId)) continue;
    seen.add(a.appleId);
    out.push(a);
    if (out.length >= max) break;
  }
  return out;
}

/** What a phone sent, kept only if it has the shape of an album, so nothing else is ever stored. Null if it isn't a list at all. */
export function cleanListening(input: unknown): ListeningAlbum[] | null {
  if (!Array.isArray(input)) return null;
  const out: ListeningAlbum[] = [];
  for (const item of input) {
    const a = item as Partial<ListeningAlbum> | null;
    if (!a || typeof a.appleId !== 'string' || !/^\d{1,20}$/.test(a.appleId)) continue;
    const title = typeof a.title === 'string' ? a.title.trim().slice(0, TITLE_MAX) : '';
    if (!title) continue;
    const artist = typeof a.artist === 'string' ? a.artist.trim().slice(0, TITLE_MAX) : '';
    const art = typeof a.artworkUrl === 'string' && a.artworkUrl.startsWith('https://') && a.artworkUrl.length <= URL_MAX ? a.artworkUrl : null;
    out.push({ appleId: a.appleId, title, artist, artworkUrl: art });
  }
  return mergeAlbums([out]);
}

// ==== Playing an album in the app ====

/** What iOS has said about Apple Music for this app, or 'unavailable' where there is no MusicKit (the web, an older build). */
export type MusicAccess = 'unavailable' | 'authorized' | 'denied' | 'restricted' | 'notDetermined';

/** The Apple Music catalog id in an album's Apple Music link, which MusicKit plays by. Null for a search link or a song link with no album. */
export function appleAlbumId(url: string | null | undefined): string | null {
  const p = url ? parseMusicLink(url) : null;
  return p?.service === 'appleMusic' && p.kind === 'album' && p.id && /^\d+$/.test(p.id) ? p.id : null;
}

/**
 * How an Apple Music listener plays an album: 'native' in the app through MusicKit (their subscription,
 * with its own controls), 'offer' to embed it and offer to allow Apple Music first, or 'embed' for
 * Apple's web player alone. Anything that can't play natively falls back to the embed, never to nothing.
 */
export function applePlayback(albumId: string | null, access: MusicAccess): 'native' | 'offer' | 'embed' {
  if (!albumId) return 'embed';
  if (access === 'authorized') return 'native';
  return access === 'notDetermined' ? 'offer' : 'embed';
}

const titleKey = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/** Whether the player's title is this song's. Apple's can carry more than ours ("Walk On (Remastered)"). */
export function sameTitle(a: string, b: string): boolean {
  const [x, y] = [titleKey(a), titleKey(b)];
  return !!x && !!y && (x.startsWith(y) || y.startsWith(x));
}

/**
 * Which of an album's tracks MusicKit is playing, found by title, since that is all the player
 * reports. Apple's title can carry more than ours ("Walk On (Remastered)"), so an exact match is
 * tried first and then one that starts the other. When several tracks match, `hint` (the one last
 * tapped or heard) wins, then the next one after it. -1 when none does.
 */
export function currentTrackIndex(titles: string[], playing: string, hint = -1): number {
  const want = titleKey(playing);
  if (!want) return -1;
  const keys = titles.map(titleKey);
  let hits = keys.flatMap((k, i) => (k === want ? [i] : []));
  if (!hits.length) hits = keys.flatMap((k, i) => (k && (k.startsWith(want) || want.startsWith(k)) ? [i] : []));
  if (!hits.length) return -1;
  return hits.includes(hint) ? hint : (hits.find((i) => i > hint) ?? hits[0]);
}
