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
import type { AlbumCandidate, EpisodeCandidate, ShowCandidate, Track } from '../../shared/types.ts';
import type { CoverColors } from '../../shared/albumColors.ts';
import { fileKey, type TranscriptLine } from '../../shared/transcript.ts';
import { type Feed, parseFeed } from '../../shared/feed.ts';
import { tags, withoutTags } from '../../shared/tags.ts';
import { type AlbumLinks, artworkAt, matchScore, normalizeTitle, parseMusicLink, type ParsedLink, WEB_SOURCE_NAMES, webItemKey } from '../../shared/links.ts';
import { HttpError } from './errors.ts';
import { PocketCasts } from './pocketcasts.ts';
import { readCoverColors } from './coverColors.ts';
import { type FetchDeps, guardedFetch, safeGet } from './safeFetch.ts';
import { FEED_ACCEPT, FEED_MAX_BYTES, fetchTranscript } from './transcriptFetch.ts';

type Fetch = typeof fetch;

// iTunes refuses requests without a browser-like User-Agent (403 with an empty body).
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
const TIMEOUT = 8_000;
/** How much of a page is read for its title tags, which are in its <head>. */
const PAGE_CHARS = 512_000;
/** UTF-8 takes at most this many bytes for each of those. */
const PAGE_MAX_BYTES = PAGE_CHARS * 3;
/** As many redirects as a browser follows (20), plus the first request. Short links and stores can take several. */
const PAGE_HOPS = 21;
/** Longer than any album, song or episode is called. */
const PAGE_TITLE_MAX = 1000;

export interface ResolvedAlbum {
  kind: 'album' | 'episode' | 'video' | 'mix';
  /** Videos and mixes: the page they live on, as a key that's the same however the link was written. */
  externalKey?: string | null;
  /** Episodes only: the Apple episode, its show, when it came out, how long it is, its show notes. */
  appleEpisodeId?: string | null;
  showId?: string | null;
  released?: string | null;
  durationMs?: number | null;
  description?: string | null;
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
  /** Podcast shows and episodes matching a search. */
  searchPodcasts(q: string): Promise<{ shows: ShowCandidate[]; episodes: EpisodeCandidate[] }>;
  /** A show's recent episodes, newest first. */
  showEpisodes(showId: string): Promise<EpisodeCandidate[]>;
  /** Everything about one album or episode, from a search result's Apple id or a pasted link. */
  resolve(input: { appleId?: string; url?: string; episodeId?: string; showId?: string }): Promise<ResolvedAlbum>;
  /** An episode's link in Pocket Casts' own catalog, or null when it isn't found there (yet). */
  pocketCastsLink(ep: { showId?: string | null; title: string; released?: string | null; durationMs?: number | null }): Promise<string | null>;
  /** The transcript the episode's show publishes, as timed lines; empty when it has none that can be read (transcripts.ts). */
  episodeTranscript(ep: { showId: string | null; title: string; audioUrl: string | null; feedUrl?: string | null }): Promise<TranscriptLine[]>;
  /** A catalog show and the address of its feed, or null when the catalog gives none. */
  podcastShow(showId: string): Promise<{ feedUrl: string; title: string; artist: string; artworkUrl: string | null } | null>;
  /** A podcast's feed, and the address it came from after any redirects; null when it can't be read as one. */
  podcastFeed(url: string): Promise<(Feed & { url: string }) | null>;
  /** The catalog's episode for one in a show's feed (same audio file, or same title), or null. */
  catalogEpisode(showId: string, ep: { title: string; audioUrl: string }): Promise<ResolvedAlbum | null>;
  /** The main colors of a cover, or null when it can't be read (coverColors.ts). */
  coverColors(artworkUrl: string): Promise<CoverColors | null>;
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
interface ItunesShow {
  wrapperType: 'track';
  kind: 'podcast';
  collectionId: number;
  collectionName: string;
  artistName: string;
  artworkUrl600?: string;
  artworkUrl100?: string;
  trackCount?: number;
  feedUrl?: string;
}
interface ItunesEpisode {
  wrapperType: 'podcastEpisode';
  trackId: number;
  collectionId: number;
  collectionName: string;
  trackName: string;
  releaseDate?: string;
  trackTimeMillis?: number;
  artworkUrl600?: string;
  artworkUrl160?: string;
  trackViewUrl?: string;
  episodeUrl?: string;
  description?: string;
  shortDescription?: string;
}
type ItunesResult = ItunesCollection | ItunesTrack | ItunesShow | ItunesEpisode;
const isShow = (r: ItunesResult): r is ItunesShow => r.wrapperType === 'track' && (r as ItunesShow).kind === 'podcast';
const isEpisode = (r: ItunesResult): r is ItunesEpisode => r.wrapperType === 'podcastEpisode';

/** Show notes as plain text: tags out, the common entities decoded, kept to a few paragraphs. */
export function plainText(html: string | undefined | null, max = 4000): string | null {
  if (!html) return null;
  const text = withoutTags(html.replace(/<br\s*\/?>|<\/p>/gi, '\n'))
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&rsquo;/g, '\u2019')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return text ? text.slice(0, max) : null;
}

function episodeCandidate(e: ItunesEpisode): EpisodeCandidate {
  return {
    episodeId: String(e.trackId),
    showId: String(e.collectionId),
    title: e.trackName,
    show: e.collectionName,
    // The day it was published, as the catalog states it (a UTC date: a show's own date, not "today").
    released: e.releaseDate ? e.releaseDate.slice(0, 10) : null,
    durationMs: e.trackTimeMillis ?? null,
    artworkUrl: artworkAt(e.artworkUrl600 ?? e.artworkUrl160, 600),
  };
}

function episodeFrom(e: ItunesEpisode): ResolvedAlbum {
  const c = episodeCandidate(e);
  return {
    kind: 'episode',
    title: c.title,
    artist: c.show,
    year: yearOf(e.releaseDate),
    genre: null,
    artworkUrl: c.artworkUrl,
    trackCount: null,
    appleId: null,
    appleEpisodeId: c.episodeId,
    showId: c.showId,
    released: c.released,
    durationMs: c.durationMs,
    description: plainText(e.description ?? e.shortDescription),
    spotifyId: null,
    links: { applePodcasts: cleanAppleUrl(e.trackViewUrl), audio: e.episodeUrl ?? null },
    tracks: [],
  };
}

const WHOLE_SHOW = "That's a link to a whole show. Search for the show under Podcasts on the Send screen and pick an episode.";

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

/**
 * What each <meta> says, by its property or name. Each tag is read on its own and once through, however
 * long or unfinished it is, and a ">" inside its quotes doesn't end it.
 */
function metaTags(head: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const tag of head.split(/<meta(?=[\s/>])/i).slice(1)) {
    const attribute = /\b(property|name|content)=(["'])/gi;
    const names: string[] = [];
    let content: string | null = null;
    let at = 0;
    for (let m = attribute.exec(tag); m && !tag.slice(at, m.index).includes('>'); m = attribute.exec(tag)) {
      const end = tag.indexOf(m[2], attribute.lastIndex);
      if (end < 0) break;
      const value = tag.slice(attribute.lastIndex, end);
      if (m[1].toLowerCase() === 'content') content ??= value;
      else names.push(value.toLowerCase());
      at = end + 1;
      attribute.lastIndex = at;
    }
    if (content === null) continue;
    for (const name of names) if (!found.has(name)) found.set(name, content);
  }
  return found;
}

/** The title tags of a web page, read from the start of its HTML. */
export function pageMeta(html: string): { title: string | null; ogTitle: string | null; ogDescription: string | null; ogImage: string | null } {
  const head = html.slice(0, PAGE_CHARS);
  const decode = (s: string) =>
    s
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;|&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      // A number that isn't a character's stays as it was written.
      .replace(/&#(\d+);/g, (m, n) => (Number(n) <= 0x10ffff ? String.fromCodePoint(Number(n)) : m))
      .trim();
  const metas = metaTags(head);
  const meta = (prop: string) => {
    const v = metas.get(prop);
    return v ? decode(v) : null;
  };
  let title: string | null = null;
  for (const { body } of tags(head, 'title', true)) {
    if (body.includes('<')) continue;
    title = decode(body).slice(0, PAGE_TITLE_MAX);
    break;
  }
  return { title, ogTitle: meta('og:title')?.slice(0, PAGE_TITLE_MAX) ?? null, ogDescription: meta('og:description'), ogImage: meta('og:image') };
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
  // ...and a song's reads "The Weeknd · Song · 2019", with the song's name as the og:title.
  if (meta.ogTitle && d && d.length >= 2 && /^song$/i.test(d[1])) return { title: meta.ogTitle, artist: d[0], kind: 'track' };
  if (meta.ogTitle) return { title: meta.ogTitle, artist: null, kind: null };
  return null;
}

/**
 * The episode and show a podcast page names in its title tags: "Bliss - Radiolab | Podcast on
 * Spotify", "Bliss — Radiolab — Overcast", "Bliss - Radiolab | Pocket Casts". Returns just a title
 * when the show can't be told apart.
 */
export function guessEpisodeFromMeta(meta: ReturnType<typeof pageMeta>): { title: string; show: string | null } | null {
  for (const raw of [meta.ogTitle, meta.title].filter((x): x is string => !!x)) {
    const s = raw
      .replace(/\s*[|\u2014\u2013-]\s*(Podcast on Spotify|Spotify|Overcast|Pocket Casts|Apple Podcasts|YouTube)\s*$/i, '')
      .trim();
    const parts = s.split(/\s+[\u2014\u2013|-]\s+/);
    if (parts.length >= 2) return { title: parts[0], show: parts[1] };
    if (s) return { title: s, show: null };
  }
  return null;
}

interface SpotifyEpisode {
  id: string;
  name: string;
  release_date?: string;
  duration_ms?: number;
  description?: string;
  images?: { url: string; width: number }[];
  show?: { name: string };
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
  episode(id: string) {
    return this.get<SpotifyEpisode>(`/episodes/${id}?market=US`);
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
  /** For the services themselves, whose addresses are written in this file and pocketcasts.ts. */
  fetch: Fetch;
  /** For any other address: a pasted link, a show's feed, a cover (safeFetch.ts). */
  private anywhere: FetchDeps;
  spotify: SpotifyApi | null;
  private pocketCasts: PocketCasts;
  constructor(opts: { fetch?: Fetch; spotify?: SpotifyApi | null } = {}) {
    this.fetch = opts.fetch ?? fetch;
    this.anywhere = { fetch: opts.fetch ?? guardedFetch };
    this.spotify = opts.spotify ?? null;
    this.pocketCasts = new PocketCasts(this.fetch);
  }

  async pocketCastsLink(ep: { showId?: string | null; title: string; released?: string | null; durationMs?: number | null }) {
    if (!ep.showId || !/^\d+$/.test(ep.showId)) return null;
    return this.pocketCasts.episodeLink(ep.showId, { title: ep.title, released: ep.released ?? null, durationMs: ep.durationMs ?? null });
  }

  async episodeTranscript(ep: { showId: string | null; title: string; audioUrl: string | null; feedUrl?: string | null }) {
    const feedUrl = ep.feedUrl ?? (ep.showId ? (await this.podcastShow(ep.showId))?.feedUrl : null);
    return feedUrl ? fetchTranscript(feedUrl, ep, this.anywhere) : [];
  }

  async podcastShow(showId: string) {
    if (!/^\d+$/.test(showId)) return null;
    const show = (await this.itunes('lookup', { id: showId, entity: 'podcast' })).find(isShow);
    return show?.feedUrl ? { feedUrl: show.feedUrl, title: show.collectionName, artist: show.artistName, artworkUrl: artworkAt(show.artworkUrl600 ?? show.artworkUrl100, 600) } : null;
  }

  async podcastFeed(url: string) {
    const got = await safeGet(url, this.anywhere, { max: FEED_MAX_BYTES, accept: FEED_ACCEPT });
    const feed = got ? parseFeed(got.body) : null;
    return feed ? { ...feed, url: got!.url } : null;
  }

  async catalogEpisode(showId: string, ep: { title: string; audioUrl: string }) {
    if (!/^\d+$/.test(showId)) return null;
    const recent = (await this.itunes('lookup', { id: showId, entity: 'podcastEpisode', limit: '200' })).filter(isEpisode);
    const hit =
      recent.find((e) => e.episodeUrl && fileKey(e.episodeUrl) === fileKey(ep.audioUrl)) ?? recent.find((e) => normalizeTitle(e.trackName) === normalizeTitle(ep.title));
    if (!hit) return null;
    const album = episodeFrom(hit);
    const pocketCasts = await this.pocketCastsLink(album);
    return pocketCasts ? { ...album, links: { ...album.links, pocketCasts } } : album;
  }

  coverColors(artworkUrl: string) {
    return readCoverColors(artworkUrl, this.anywhere);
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
      throw new HttpError(503, "Couldn't reach the catalog. Check your connection and try again.");
    }
    if (!res.ok) {
      console.error('itunes answered', res.status, path);
      throw new HttpError(503, "The catalog didn't answer. Try again in a minute.");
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

  async searchPodcasts(q: string) {
    const term = q.trim();
    if (!term) return { shows: [], episodes: [] };
    const [shows, episodes] = await Promise.all([
      this.itunes('search', { term, media: 'podcast', entity: 'podcast', limit: '8' }),
      this.itunes('search', { term, media: 'podcast', entity: 'podcastEpisode', limit: '15' }),
    ]);
    return {
      shows: shows.filter(isShow).map((p) => ({
        showId: String(p.collectionId),
        title: p.collectionName,
        artist: p.artistName,
        artworkUrl: artworkAt(p.artworkUrl600 ?? p.artworkUrl100, 600),
        episodeCount: p.trackCount ?? null,
      })),
      episodes: episodes.filter(isEpisode).map(episodeCandidate),
    };
  }

  async showEpisodes(showId: string) {
    if (!/^\d+$/.test(showId)) return [];
    const results = await this.itunes('lookup', { id: showId, entity: 'podcastEpisode', limit: '50' });
    return results.filter(isEpisode).map(episodeCandidate);
  }

  /**
   * One episode by its Apple id. The catalog can't look an episode up directly, so it's found in
   * its show's latest 200, or failing that by searching for its title (from a link's words).
   */
  private async appleEpisode(episodeId: string, showId: string | null, words?: string): Promise<ResolvedAlbum | null> {
    if (showId) {
      const recent = await this.itunes('lookup', { id: showId, entity: 'podcastEpisode', limit: '200' });
      const hit = recent.filter(isEpisode).find((e) => String(e.trackId) === episodeId);
      if (hit) return episodeFrom(hit);
    }
    if (words) {
      const found = await this.itunes('search', { term: words, media: 'podcast', entity: 'podcastEpisode', limit: '50' });
      const hit = found.filter(isEpisode).find((e) => String(e.trackId) === episodeId);
      if (hit) return episodeFrom(hit);
    }
    return null;
  }

  /** The Apple catalog's episode for a title and show, if it has one that matches well enough. */
  private async matchAppleEpisode(title: string, show: string | null): Promise<ResolvedAlbum | null> {
    const found = (await this.itunes('search', { term: show ? `${show} ${title}` : title, media: 'podcast', entity: 'podcastEpisode', limit: '15' })).filter(isEpisode);
    let best: ItunesEpisode | null = null;
    let bestScore = 0;
    for (const e of found) {
      const score = show ? matchScore({ title, artist: show }, { title: e.trackName, artist: e.collectionName }) : matchScore({ title, artist: e.collectionName }, { title: e.trackName, artist: e.collectionName });
      if (score > bestScore) [best, bestScore] = [e, score];
    }
    return best && bestScore >= MATCH ? episodeFrom(best) : null;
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
      kind: 'album',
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
      (r): r is ItunesTrack => r.wrapperType === 'track' && !isShow(r) && matchScore({ title, artist }, { title: r.trackName, artist: r.artistName }) >= MATCH,
    );
    return song ? this.appleAlbum(String(song.collectionId)) : null;
  }

  private async page(url: string): Promise<{ meta: ReturnType<typeof pageMeta>; finalUrl: string } | null> {
    const got = await safeGet(url, this.anywhere, { max: PAGE_MAX_BYTES, accept: 'text/html', userAgent: UA, hops: PAGE_HOPS, signal: AbortSignal.timeout(TIMEOUT) });
    return got && { meta: pageMeta(got.body), finalUrl: got.url };
  }

  async resolve(input: { appleId?: string; url?: string; episodeId?: string; showId?: string }): Promise<ResolvedAlbum> {
    const album = await this.resolveCatalog(input);
    if (album.kind !== 'episode' || album.links.pocketCasts) return album;
    const pocketCasts = await this.pocketCastsLink(album);
    return pocketCasts ? { ...album, links: { ...album.links, pocketCasts } } : album;
  }

  private async resolveCatalog(input: { appleId?: string; url?: string; episodeId?: string; showId?: string }): Promise<ResolvedAlbum> {
    let album: ResolvedAlbum | null;
    if (input.episodeId) {
      if (!/^\d+$/.test(input.episodeId)) throw new HttpError(400, "That episode couldn't be found. Search for it again.");
      album = await this.appleEpisode(input.episodeId, input.showId && /^\d+$/.test(input.showId) ? input.showId : null);
      if (!album) throw new HttpError(404, "That episode isn't in the catalog anymore. Search for it again.");
      return album;
    }
    if (input.appleId) {
      if (!/^\d+$/.test(input.appleId)) throw new HttpError(400, "That album couldn't be found. Search for it again.");
      album = await this.appleAlbum(input.appleId);
      if (!album) throw new HttpError(404, "That album isn't in the catalog anymore. Search for it again.");
    } else {
      const parsed = parseMusicLink(input.url ?? '');
      if (!parsed) throw new HttpError(400, "That doesn't look like a link. Paste a link to an album, or search by name.");
      album = await this.fromLink(parsed);
    }
    if (this.spotify && !album.links.spotify && album.kind === 'album') {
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
    if (link.kind === 'video' || link.kind === 'mix') return this.webItemFromLink(link);
    if (link.kind === 'show') {
      const where = WEB_SOURCE_NAMES[link.service];
      throw new HttpError(422, where ? `That's a link to a whole ${link.service === 'nts' ? 'show' : 'profile'} on ${where}. Open the one you mean and share its link.` : WHOLE_SHOW);
    }
    if (link.kind === 'episode' || link.service === 'applePodcasts' || link.service === 'overcast' || link.service === 'pocketCasts') return this.episodeFromLink(link);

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
        // A Spotify API that errors (a revoked key, an outage) falls through to reading the page.
        try {
          const albumId = link.kind === 'track' ? await this.spotify.albumOfTrack(link.id) : link.id;
          const s = albumId ? await this.spotify.album(albumId) : null;
          if (s) return await this.fromSpotifyAlbum(s);
        } catch (e) {
          console.error('spotify lookup failed', e);
        }
        // The API had no answer (not found, or a track it won't serve): read the page instead.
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
      kind: 'album',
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

  /**
   * A YouTube video or a SoundCloud, Mixcloud or NTS mix: its title, who made it and its picture,
   * from the site's own oEmbed answer (YouTube, SoundCloud, Mixcloud) or its page's title tags (NTS).
   * None of them say how long it is without an API key, so a video or mix has no length.
   */
  private async webItemFromLink(link: ParsedLink, hops = 0): Promise<ResolvedAlbum> {
    const where = WEB_SOURCE_NAMES[link.service] ?? 'that site';
    const unreadable = new HttpError(422, `Couldn't read that link from ${where}. Check it opens, then try again.`);
    // on.soundcloud.com short links: follow to the real address first.
    if (link.service === 'soundcloud' && new URL(link.url).hostname === 'on.soundcloud.com' && hops === 0) {
      const p = await this.page(link.url);
      const next = p ? parseMusicLink(p.finalUrl) : null;
      if (!next || next.kind !== 'mix' || new URL(next.url).hostname === 'on.soundcloud.com') throw unreadable;
      return this.webItemFromLink(next, 1);
    }
    const oembed =
      link.service === 'youtube'
        ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link.url)}`
        : link.service === 'soundcloud'
          ? `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(link.url)}`
          : link.service === 'mixcloud'
            ? `https://app.mixcloud.com/oembed/?format=json&url=${encodeURIComponent(link.url)}`
            : null;
    let title: string | null = null;
    let artist: string | null = null;
    let image: string | null = null;
    if (oembed) {
      try {
        const res = await this.fetch(oembed, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(TIMEOUT) });
        if (res.status === 404 || res.status === 401 || res.status === 403) throw new HttpError(422, `${where} says that link isn't there, or isn't public.`);
        if (!res.ok) throw unreadable;
        const o = (await res.json()) as { title?: string; author_name?: string; thumbnail_url?: string; image?: string };
        title = o.title?.trim() || null;
        artist = o.author_name?.trim() || null;
        image = o.thumbnail_url ?? o.image ?? null;
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(503, `Couldn't reach ${where}. Try again in a minute.`);
      }
    } else {
      const p = await this.page(link.url);
      if (!p) throw unreadable;
      title = (p.meta.ogTitle ?? p.meta.title)?.replace(/\s*\|\s*Listen on NTS\s*$/i, '').replace(/\s+/g, ' ').trim() || null;
      artist = 'NTS Radio';
      image = p.meta.ogImage;
    }
    if (!title) throw unreadable;
    // SoundCloud titles read "Flickermood by Forss": keep the title, the uploader is the artist.
    if (link.service === 'soundcloud' && artist && title.endsWith(` by ${artist}`)) title = title.slice(0, -` by ${artist}`.length);
    const key = webItemKey(link);
    return {
      kind: link.service === 'youtube' ? 'video' : 'mix',
      externalKey: key,
      title,
      artist: artist ?? where,
      year: null,
      genre: null,
      artworkUrl: link.service === 'youtube' && link.id ? `https://i.ytimg.com/vi/${link.id}/hqdefault.jpg` : image,
      trackCount: null,
      appleId: null,
      spotifyId: null,
      links: { other: link.url },
      tracks: [],
    };
  }

  /** A podcast episode from a pasted link: Apple Podcasts directly, Spotify by its API or page, anything else by its page. */
  private async episodeFromLink(link: ParsedLink): Promise<ResolvedAlbum> {
    const unreadable = new HttpError(422, "Couldn't find an episode at that link. Search for the show under Podcasts instead.");
    if (link.service === 'applePodcasts') {
      if (!link.id) throw new HttpError(422, WHOLE_SHOW);
      const slug = /\/podcast\/([^/]+)\/id\d+/.exec(new URL(link.url).pathname)?.[1]?.replace(/-/g, ' ');
      const ep = await this.appleEpisode(link.id, link.showId ?? null, slug);
      if (!ep) throw unreadable;
      return ep;
    }
    // A link from an app that has its own field keeps it there, so that app's button opens the episode.
    const own: AlbumLinks =
      link.service === 'spotify' && link.id
        ? { spotify: `https://open.spotify.com/episode/${link.id}` }
        : link.service === 'overcast' && link.kind === 'episode'
          ? { overcast: link.url }
          : link.service === 'pocketCasts' && link.kind === 'episode'
            ? { pocketCasts: link.url }
            : { other: link.url };
    const spotifyId = link.service === 'spotify' ? link.id : null;
    let title: string | null = null;
    let show: string | null = null;
    let extra: Partial<ResolvedAlbum> = {};
    if (this.spotify && link.service === 'spotify' && link.id) {
      // A Spotify API that errors (a revoked key, an outage) falls through to reading the page.
      try {
        const e = await this.spotify.episode(link.id);
        if (!e) throw unreadable;
        title = e.name;
        show = e.show?.name ?? null;
        const image = [...(e.images ?? [])].sort((a, b) => b.width - a.width)[0];
        extra = { released: e.release_date ?? null, durationMs: e.duration_ms ?? null, description: plainText(e.description), artworkUrl: image?.url ?? null, year: yearOf(e.release_date) };
      } catch (err) {
        if (err instanceof HttpError) throw err;
        console.error('spotify lookup failed', err);
      }
    }
    if (title === null) {
      const p = await this.page(link.url);
      const guess = p ? guessEpisodeFromMeta(p.meta) : null;
      if (!guess) throw unreadable;
      title = guess.title;
      show = guess.show;
      extra = { artworkUrl: p?.meta.ogImage ?? null, description: plainText(p?.meta.ogDescription) };
    }
    const apple = await this.matchAppleEpisode(title, show);
    if (apple) return { ...apple, spotifyId, links: { ...apple.links, ...own } };
    if (!show) throw unreadable;
    return {
      kind: 'episode',
      title,
      artist: show,
      year: extra.year ?? null,
      genre: null,
      artworkUrl: extra.artworkUrl ?? null,
      trackCount: null,
      appleId: null,
      appleEpisodeId: null,
      showId: null,
      released: extra.released ?? null,
      durationMs: extra.durationMs ?? null,
      description: extra.description ?? null,
      spotifyId,
      links: own,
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
      kind: 'album',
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
