/**
 * Music links: recognizing a pasted link, and building the link each listener opens. Every album
 * gets a link for each streaming service the app supports. Where the exact album page isn't known
 * (YouTube Music always, Spotify when the server has no Spotify credentials), the link is a search
 * for the artist and title, which the service's app opens straight into its results.
 */

export const SERVICES = ['spotify', 'appleMusic', 'youtubeMusic'] as const;
export type Service = (typeof SERVICES)[number];

export const SERVICE_NAMES: Record<Service, string> = {
  spotify: 'Spotify',
  appleMusic: 'Apple Music',
  youtubeMusic: 'YouTube Music',
};

export type LinkService = Service | 'bandcamp' | 'tidal' | 'deezer' | 'other';

export interface ParsedLink {
  service: LinkService;
  kind: 'album' | 'track' | 'unknown';
  /** The service's own id for the album or track, where the link carries one. */
  id: string | null;
  url: string;
}

/** Pulls the first http(s) link out of whatever was pasted (a share sheet often adds words around it). */
export function extractUrl(text: string): string | null {
  const t = text.trim();
  const spotifyUri = /spotify:(album|track):([A-Za-z0-9]{22})/.exec(t);
  if (spotifyUri) return `https://open.spotify.com/${spotifyUri[1]}/${spotifyUri[2]}`;
  const m = /https?:\/\/[^\s<>"']+/i.exec(t);
  return m ? m[0].replace(/[).,!?]+$/, '') : null;
}

export function parseMusicLink(text: string): ParsedLink | null {
  const raw = extractUrl(text);
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, '');
  const path = u.pathname;
  const url = u.toString();

  if (host === 'open.spotify.com' || host === 'play.spotify.com') {
    const m = /^\/(?:intl-[a-z-]+\/)?(album|track)\/([A-Za-z0-9]{22})/.exec(path);
    if (m) return { service: 'spotify', kind: m[1] as 'album' | 'track', id: m[2], url: `https://open.spotify.com/${m[1]}/${m[2]}` };
    return { service: 'spotify', kind: 'unknown', id: null, url };
  }
  if (host === 'spotify.link' || host === 'spotify.app.link') return { service: 'spotify', kind: 'unknown', id: null, url };

  if (host === 'music.apple.com' || host === 'itunes.apple.com' || host === 'geo.music.apple.com') {
    const track = u.searchParams.get('i');
    const album = /\/album\/(?:[^/]+\/)?(?:id)?(\d+)/.exec(path);
    if (track && /^\d+$/.test(track)) return { service: 'appleMusic', kind: 'track', id: track, url };
    if (album) return { service: 'appleMusic', kind: 'album', id: album[1], url };
    const song = /\/song\/(?:[^/]+\/)?(\d+)/.exec(path);
    if (song) return { service: 'appleMusic', kind: 'track', id: song[1], url };
    return { service: 'appleMusic', kind: 'unknown', id: null, url };
  }

  if (host === 'music.youtube.com' || host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    const list = u.searchParams.get('list');
    if (list && list.startsWith('OLAK5uy_')) return { service: 'youtubeMusic', kind: 'album', id: list, url: `https://music.youtube.com/playlist?list=${list}` };
    const browse = /^\/browse\/(MPREb_[A-Za-z0-9_-]+)/.exec(path);
    if (browse) return { service: 'youtubeMusic', kind: 'album', id: browse[1], url };
    return { service: 'youtubeMusic', kind: 'unknown', id: null, url };
  }

  if (host.endsWith('.bandcamp.com')) {
    const kind = path.startsWith('/album/') ? 'album' : path.startsWith('/track/') ? 'track' : 'unknown';
    return { service: 'bandcamp', kind, id: null, url };
  }
  if (host === 'tidal.com' || host === 'listen.tidal.com') {
    const m = /\/(album|track)\/(\d+)/.exec(path);
    return m ? { service: 'tidal', kind: m[1] as 'album' | 'track', id: m[2], url } : { service: 'tidal', kind: 'unknown', id: null, url };
  }
  if (host === 'deezer.com' || host === 'deezer.page.link' || host === 'link.deezer.com') {
    const m = /\/(album|track)\/(\d+)/.exec(path);
    return m ? { service: 'deezer', kind: m[1] as 'album' | 'track', id: m[2], url } : { service: 'deezer', kind: 'unknown', id: null, url };
  }
  return { service: 'other', kind: 'unknown', id: null, url };
}

export interface AlbumLinks {
  spotify?: string | null;
  appleMusic?: string | null;
  youtubeMusic?: string | null;
  /** The link someone pasted from a service the app doesn't open directly (Bandcamp, Tidal...). */
  other?: string | null;
}

export interface OpenLink {
  service: Service;
  url: string;
  /** False for a search link: the service opens on its results for the album, not the album. */
  exact: boolean;
}

/** Where "Open in <service>" goes for an album, in each supported service. */
export function linkFor(service: Service, album: { title: string; artist: string; links: AlbumLinks }): OpenLink {
  const exact = album.links[service];
  if (exact) return { service, url: exact, exact: true };
  const q = encodeURIComponent(`${album.artist} ${album.title}`.trim());
  const url =
    service === 'spotify'
      ? `https://open.spotify.com/search/${q}`
      : service === 'appleMusic'
        ? `https://music.apple.com/us/search?term=${q}`
        : `https://music.youtube.com/search?q=${q}`;
  return { service, url, exact: false };
}

/** An Apple artwork URL at a given size (the catalog serves any square size from the same path). */
export function artworkAt(url: string | null | undefined, size: number): string | null {
  if (!url) return null;
  return url.replace(/\/\d+x\d+(bb)?(-\d+)?\.(jpg|png|webp)$/, `/${size}x${size}bb.jpg`);
}

/** Lowercase, no accents, no punctuation or edition notes: for telling whether two titles are the same album. */
export function normalizeTitle(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s*[([][^)\]]*(edition|remaster|deluxe|version|expanded|anniversary|bonus|mono|stereo)[^)\]]*[)\]]/g, '')
    .replace(/\s+-\s+(single|ep)$/, '')
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** How well a candidate matches a wanted title and artist: 0 (no) to 1 (same normalized strings). */
export function matchScore(want: { title: string; artist: string }, got: { title: string; artist: string }): number {
  const wt = normalizeTitle(want.title);
  const gt = normalizeTitle(got.title);
  const wa = normalizeTitle(want.artist);
  const ga = normalizeTitle(got.artist);
  const title = wt === gt ? 1 : wt && gt && (gt.startsWith(wt) || wt.startsWith(gt)) ? 0.7 : 0;
  const artist = wa === ga ? 1 : wa && ga && (ga.includes(wa) || wa.includes(ga)) ? 0.7 : 0;
  return title * 0.6 + artist * 0.4;
}
