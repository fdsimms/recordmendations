/**
 * Finding albums. The Apple catalog (the free iTunes Search API, no key) is the backbone: search,
 * artwork, tracks and the Apple Music link. Spotify's API fills in the exact Spotify link when the
 * server has Spotify credentials (SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET); without them the app
 * opens a Spotify search for the album instead. YouTube Music has no API, so it is always a search.
 *
 * A pasted link from anywhere is read for its album and artist (the service's API, or the page's
 * own title tags) and matched to the Apple catalog. The app always shows what was found before it's
 * sent, so a wrong match is caught by a person, not trusted blindly.
 *
 * song.link (Odesli) used to do the cross-service matching; its public API closed in 2026.
 */
import type { AlbumCandidate, Track } from '../../shared/types.ts';
import { type AlbumLinks, artworkAt, matchScore, parseMusicLink, type ParsedLink } from '../../shared/links.ts';
import { HttpError } from './errors.ts';

type Fetch = typeof fetch;

// iTunes refuses requests without a browser-like User-Agent (403 with an empty body).
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const TIMEOUT = 8_000;

export interface ResolvedAlbum {
  title: string;
  artist: string;
  year: number | null;
  genre: string | null;
  artworkUrl: string | null;
  trackCount: number | null;
  appleId: string | null;
  spotifyId: string | null;
  links: AlbumLinks;
  tracks: Track[];
}

export interface Music {
  search(q: string): Promise<AlbumCandidate[]>;
  /** Everything about one album, from a search result's Apple id or a pasted link. */
  resolve(input: { appleId?: string; url?: string }): Promise<ResolvedAlbum>;
}

interface ItunesCollection {
  wrapperType: 'collection';
  collectionType?: string;
  collectionId: number;
  collectionName: string;
  artistName: string;
  collectionViewUrl?: string;
  artworkUrl100?: string;
  trackCount?: number;
  releaseDate?: string;
  primaryGenreName?: string;
}
interface ItunesTrack {
  wrapperType: 'track';
  kind?: string;
  collectionId: number;
  collectionName: string;
  artistName: string;
  trackName: string;
  trackNumber?: number;
  discNumber?: number;
  trackTimeMillis?: number;
}
type ItunesResult = ItunesCollection | ItunesTrack;

const cleanAppleUrl = (u: string | undefined) => (u ? u.replace(/[?&]uo=\d+$/, '') : null);
const yearOf = (d: string | undefined | null) => {
  const y = d ? Number(d.slice(0, 4)) : NaN;
  return Number.isFinite(y) && y > 1000 ? y : null;
};

function candidateFrom(c: ItunesCollection): AlbumCandidate {
  return {
    appleId: String(c.collectionId),
    title: c.collectionName,
    artist: c.artistName,
    year: yearOf(c.releaseDate),
    artworkUrl: artworkAt(c.artworkUrl100, 600),
    trackCount: c.trackCount ?? null,
    genre: c.primaryGenreName ?? null,
  };
}

/** The title tags of a web page, read from its HTML (the first 512 KB is plenty for <head>). */
export function pageMeta(html: string): { title: string | null; ogTitle: string | null; ogDescription: string | null; ogImage: string | null } {
  const head = html.slice(0, 512_000);
  const decode = (s: string) =>
    s
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      .trim();
  const meta = (prop: string) => {
    const a = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`, 'i').exec(head);
    const b = new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`, 'i').exec(head);
    const v = a?.[1] ?? b?.[1];
    return v ? decode(v) : null;
  };
  const t = /<title[^>]*>([^<]*)<\/title>/i.exec(head);
  return { title: t ? decode(t[1]) : null, ogTitle: meta('og:title'), ogDescription: meta('og:description'), ogImage: meta('og:image') };
}

/**
 * The album (or song) and artist a music page names in its title tags. Each store words its titles
 * its own way; these are the shapes seen on Spotify, Apple Music, YouTube Music, Bandcamp, Tidal and
 * Deezer. Returns the best guess, or just a title when the artist can't be told apart.
 */
export function guessFromMeta(meta: ReturnType<typeof pageMeta>): { title: string; artist: string | null; kind: 'album' | 'track' | null } | null {
  const candidates = [meta.title, meta.ogTitle].filter((s): s is string => !!s);
  for (const raw of candidates) {
    const s = raw.replace(/\s*[|–-]\s*(Spotify|Apple Music|YouTube Music|TIDAL|Deezer|Bandcamp)\s*$/i, '').replace(/\s+on (TIDAL|Apple Music|Spotify)$/i, '');
    let m = /^(.+?) - (Album|Single|EP|Compilation) by (.+)$/i.exec(s);
    if (m) return { title: m[1], artist: m[3], kind: 'album' };
    m = /^(.+?) - song(?: and lyrics)? by (.+)$/i.exec(s);
    if (m) return { title: m[1], artist: m[2], kind: 'track' };
    m = /^(.+?) by (.+?) on Apple Music$/i.exec(raw);
    if (m) return { title: m[1], artist: m[2], kind: null };
    m = /^(.+?), by (.+)$/.exec(s); // Bandcamp
    if (m) return { title: m[1], artist: m[2], kind: null };
    m = /^(.+?) by (.+)$/.exec(s); // Tidal
    if (m) return { title: m[1], artist: m[2], kind: null };
    m = /^(.+?) - (.+?)$/.exec(s); // Deezer: "Title - Artist"
    if (m) return { title: m[1], artist: m[2], kind: null };
  }
  // Spotify's description reads "Radiohead · Album · 2007 · 10 songs".
  const d = meta.ogDescription?.split(' · ');
  if (meta.ogTitle && d && d.length >= 2 && /^(album|single|ep|compilation)$/i.test(d[1])) return { title: meta.ogTitle, artist: d[0], kind: 'album' };
  if (meta.ogTitle) return { title: meta.ogTitle, artist: null, kind: null };
  return null;
}

interface SpotifyAlbum {
  id: string;
  name: string;
  artists: { name: string }[];
  release_date?: string;
  total_tracks?: number;
  genres?: string[];
  images?: { url: string; width: number }[];
  external_ids?: { upc?: string };
  tracks?: { items: { name: string; track_number: number; disc_number: number; duration_ms: number }[] };
}

export class SpotifyApi {
  private token: { value: string; expires: number } | null = null;
  clientId: string;
  clientSecret: string;
  fetch: Fetch;
  constructor(clientId: string, clientSecret: string, f: Fetch = fetch) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.fetch = f;
  }
  private async auth(): Promise<string> {
    if (this.token && this.token.expires > Date.now() + 60_000) return this.token.value;
    const res = await this.fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.clientId}:${this.clientSecret}`).toString('base64')}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: 'grant_type=client_credentials',
      signal: AbortSignal.timeout(TIMEOUT),
    });
    if (!res.ok) throw new Error(`Spotify token: ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: body.access_token, expires: Date.now() + body.expires_in * 1000 };
    return body.access_token;
  }
  async get<T>(path: string): Promise<T | null> {
    const res = await this.fetch(`https://api.spotify.com/v1${path}`, { headers: { Authorization: `Bearer ${await this.auth()}` }, signal: AbortSignal.timeout(TIMEOUT) });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(`Spotify ${path}: ${res.status}`);
    return (await res.json()) as T;
  }
  album(id: string) {
    return this.get<SpotifyAlbum>(`/albums/${id}?market=US`);
  }
  async albumOfTrack(id: string): Promise<string | null> {
    const t = await this.get<{ album: { id: string } }>(`/tracks/${id}?market=US`);
    return t?.album.id ?? null;
  }
  async findAlbum(title: string, artist: string): Promise<SpotifyAlbum | null> {
    const q = encodeURIComponent(`album:${title} artist:${artist}`);
    const r = await this.get<{ albums: { items: SpotifyAlbum[] } }>(`/search?type=album&limit=10&market=US&q=${q}`);
    let best: SpotifyAlbum | null = null;
    let bestScore = 0;
    for (const a of r?.albums.items ?? []) {
      const s = matchScore({ title, artist }, { title: a.name, artist: a.artists.map((x) => x.name).join(', ') });
      if (s > bestScore) [best, bestScore] = [a, s];
    }
    return bestScore >= MATCH ? best : null;
  }
}

/** The lowest `matchScore` taken as the same album: both title and artist at least partly agree. */
const MATCH = 0.7;

export class CatalogMusic implements Music {
  fetch: Fetch;
  spotify: SpotifyApi | null;
  constructor(opts: { fetch?: Fetch; spotify?: SpotifyApi | null } = {}) {
    this.fetch = opts.fetch ?? fetch;
    this.spotify = opts.spotify ?? null;
  }

  // Apple allows about 20 catalog calls a minute from one address, and answers 403 past that. Typing a
  // search asks the same things again and again, so answers are kept for ten minutes.
  private cache = new Map<string, { at: number; results: ItunesResult[] }>();

  private async itunes(path: string, params: Record<string, string>): Promise<ItunesResult[]> {
    const qs = new URLSearchParams({ country: 'US', ...params });
    const key = `${path}?${qs}`;
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) return hit.results;
    let res: Response;
    try {
      res = await this.fetch(`https://itunes.apple.com/${path}?${qs}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT) });
    } catch (e) {
      console.error('itunes unreachable', path, e);
      throw new HttpError(503, "Couldn't reach the music catalog. Check your connection and try again.");
    }
    if (!res.ok) {
      console.error('itunes answered', res.status, path);
      throw new HttpError(503, "The music catalog didn't answer. Try again in a minute.");
    }
    const body = (await res.json()) as { results?: ItunesResult[] };
    const results = body.results ?? [];
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(key, { at: Date.now(), results });
    return results;
  }

  async search(q: string): Promise<AlbumCandidate[]> {
    const term = q.trim();
    if (!term) return [];
    const results = await this.itunes('search', { term, entity: 'album', limit: '25' });
    return results.filter((r): r is ItunesCollection => r.wrapperType === 'collection').map(candidateFrom);
  }

  private async appleAlbum(appleId: string): Promise<ResolvedAlbum | null> {
    const results = await this.itunes('lookup', { id: appleId, entity: 'song' });
    const c = results.find((r): r is ItunesCollection => r.wrapperType === 'collection');
    if (!c) return null;
    const tracks: Track[] = results
      .filter((r): r is ItunesTrack => r.wrapperType === 'track' && (r.kind === 'song' || r.kind === 'music-video'))
      .map((t) => ({ disc: t.discNumber ?? 1, number: t.trackNumber ?? 0, title: t.trackName, ms: t.trackTimeMillis ?? null }))
      .sort((a, b) => a.disc - b.disc || a.number - b.number);
    const cand = candidateFrom(c);
    return {
      title: cand.title,
      artist: cand.artist,
      year: cand.year,
      genre: cand.genre,
      artworkUrl: cand.artworkUrl,
      trackCount: cand.trackCount,
      appleId: cand.appleId,
      spotifyId: null,
      links: { appleMusic: cleanAppleUrl(c.collectionViewUrl) },
      tracks,
    };
  }

  /** The Apple catalog's album for a title and artist, if it has one that matches well enough. */
  private async matchApple(title: string, artist: string | null): Promise<ResolvedAlbum | null> {
    const found = await this.search(artist ? `${artist} ${title}` : title);
    let best: AlbumCandidate | null = null;
    let bestScore = 0;
    for (const c of found) {
      const s = artist ? matchScore({ title, artist }, c) : matchScore({ title, artist: c.artist }, c);
      if (s > bestScore) [best, bestScore] = [c, s];
    }
    return best && bestScore >= MATCH ? this.appleAlbum(best.appleId!) : null;
  }

  /** The album a song is on, by searching the catalog's songs. */
  private async appleAlbumOfSong(title: string, artist: string): Promise<ResolvedAlbum | null> {
    const results = await this.itunes('search', { term: `${artist} ${title}`, entity: 'song', limit: '15' });
    const song = results.find(
      (r): r is ItunesTrack => r.wrapperType === 'track' && matchScore({ title, artist }, { title: r.trackName, artist: r.artistName }) >= MATCH,
    );
    return song ? this.appleAlbum(String(song.collectionId)) : null;
  }

  private async page(url: string): Promise<{ meta: ReturnType<typeof pageMeta>; finalUrl: string } | null> {
    try {
      const res = await this.fetch(url, { headers: { 'User-Agent': UA, Accept: 'text/html' }, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT) });
      if (!res.ok) return null;
      const html = (await res.text()).slice(0, 512_000);
      return { meta: pageMeta(html), finalUrl: res.url || url };
    } catch {
      return null;
    }
  }

  async resolve(input: { appleId?: string; url?: string }): Promise<ResolvedAlbum> {
    let album: ResolvedAlbum | null;
    if (input.appleId) {
      if (!/^\d+$/.test(input.appleId)) throw new HttpError(400, "That album couldn't be found. Search for it again.");
      album = await this.appleAlbum(input.appleId);
      if (!album) throw new HttpError(404, "That album isn't in the catalog anymore. Search for it again.");
    } else {
      const parsed = parseMusicLink(input.url ?? '');
      if (!parsed) throw new HttpError(400, "That doesn't look like a link. Paste a link to an album, or search by name.");
      album = await this.fromLink(parsed);
    }
    if (this.spotify && !album.links.spotify) {
      try {
        const s = await this.spotify.findAlbum(album.title, album.artist);
        if (s) album = { ...album, spotifyId: s.id, links: { ...album.links, spotify: `https://open.spotify.com/album/${s.id}` } };
      } catch (e) {
        console.error('spotify match failed', e);
      }
    }
    return album;
  }

  private async fromLink(link: ParsedLink, hops = 0): Promise<ResolvedAlbum> {
    const unreadable = new HttpError(422, "Couldn't find an album at that link. Search for it by name instead.");

    if (link.service === 'appleMusic' && link.id) {
      let id = link.id;
      if (link.kind === 'track') {
        const r = await this.itunes('lookup', { id });
        const t = r.find((x): x is ItunesTrack => x.wrapperType === 'track');
        if (!t) throw unreadable;
        id = String(t.collectionId);
      }
      const a = await this.appleAlbum(id);
      if (!a) throw unreadable;
      return a;
    }

    if (link.service === 'spotify') {
      if (link.kind === 'unknown' && hops === 0) {
        // A short spotify.link: follow it to the open.spotify.com address.
        const p = await this.page(link.url);
        const next = p ? parseMusicLink(p.finalUrl) : null;
        if (next && next.service === 'spotify' && next.kind !== 'unknown') return this.fromLink(next, 1);
        throw unreadable;
      }
      if (this.spotify && link.id) {
        const albumId = link.kind === 'track' ? await this.spotify.albumOfTrack(link.id) : link.id;
        const s = albumId ? await this.spotify.album(albumId) : null;
        if (!s) throw unreadable;
        return this.fromSpotifyAlbum(s);
      }
    }

    // Everything else, and Spotify without credentials: read the page's title tags.
    const p = await this.page(link.url);
    const guess = p ? guessFromMeta(p.meta) : null;
    if (!guess) throw unreadable;
    let apple: ResolvedAlbum | null = null;
    if (guess.kind === 'track' || link.kind === 'track') {
      if (guess.artist) apple = await this.appleAlbumOfSong(guess.title, guess.artist);
    } else {
      apple = await this.matchApple(guess.title, guess.artist);
    }
    const own = this.ownLink(link);
    if (apple) return { ...apple, ...own.ids, links: { ...apple.links, ...own.links } };
    if (!guess.artist || link.kind === 'track') throw unreadable;
    // Not in the Apple catalog (plenty of Bandcamp records aren't): keep what the page said.
    return {
      title: guess.title,
      artist: guess.artist,
      year: null,
      genre: null,
      artworkUrl: p?.meta.ogImage ?? null,
      trackCount: null,
      appleId: null,
      spotifyId: own.ids.spotifyId ?? null,
      links: own.links,
      tracks: [],
    };
  }

  /** The pasted link itself, kept as the album's link for its own service. */
  private ownLink(link: ParsedLink): { links: AlbumLinks; ids: { spotifyId?: string } } {
    if (link.service === 'spotify' && link.kind === 'album' && link.id) return { links: { spotify: link.url }, ids: { spotifyId: link.id } };
    if (link.service === 'youtubeMusic' && link.kind === 'album') return { links: { youtubeMusic: link.url }, ids: {} };
    if (link.service === 'appleMusic' || link.service === 'spotify' || link.service === 'youtubeMusic' || link.kind === 'track') return { links: {}, ids: {} };
    return { links: { other: link.url }, ids: {} };
  }

  private async fromSpotifyAlbum(s: SpotifyAlbum): Promise<ResolvedAlbum> {
    const artist = s.artists.map((a) => a.name).join(', ');
    let apple: ResolvedAlbum | null = null;
    if (s.external_ids?.upc) {
      const r = await this.itunes('lookup', { upc: s.external_ids.upc, entity: 'album' });
      const c = r.find((x): x is ItunesCollection => x.wrapperType === 'collection');
      if (c) apple = await this.appleAlbum(String(c.collectionId));
    }
    apple ??= await this.matchApple(s.name, s.artists[0]?.name ?? artist);
    const spotifyLink = { spotify: `https://open.spotify.com/album/${s.id}` };
    if (apple) return { ...apple, spotifyId: s.id, links: { ...apple.links, ...spotifyLink } };
    const image = [...(s.images ?? [])].sort((a, b) => b.width - a.width)[0];
    return {
      title: s.name,
      artist,
      year: yearOf(s.release_date),
      genre: s.genres?.[0] ?? null,
      artworkUrl: image?.url ?? null,
      trackCount: s.total_tracks ?? null,
      appleId: null,
      spotifyId: s.id,
      links: spotifyLink,
      tracks: (s.tracks?.items ?? []).map((t) => ({ disc: t.disc_number, number: t.track_number, title: t.name, ms: t.duration_ms })),
    };
  }
}
