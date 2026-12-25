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

/** Where people listen to podcasts: often not where they listen to music, so it's its own setting. */
export const PODCAST_SERVICES = ['applePodcasts', 'spotify', 'overcast', 'pocketCasts', 'youtube'] as const;
export type PodcastService = (typeof PODCAST_SERVICES)[number];

export const PODCAST_SERVICE_NAMES: Record<PodcastService, string> = {
  applePodcasts: 'Apple Podcasts',
  spotify: 'Spotify',
  overcast: 'Overcast',
  pocketCasts: 'Pocket Casts',
  youtube: 'YouTube',
};

/** Someone who hasn't picked a podcast app gets the one that goes with their music service. */
export function defaultPodcastService(music: Service): PodcastService {
  return music === 'spotify' ? 'spotify' : music === 'youtubeMusic' ? 'youtube' : 'applePodcasts';
}

export type LinkService =
  | Service
  | 'applePodcasts'
  | 'overcast'
  | 'pocketCasts'
  | 'youtube'
  | 'soundcloud'
  | 'mixcloud'
  | 'nts'
  | 'bandcamp'
  | 'tidal'
  | 'deezer'
  | 'other';

/** Where a video or mix lives, as the app names it ("Watch on YouTube", "Listen on NTS"). */
export const WEB_SOURCE_NAMES: Partial<Record<LinkService, string>> = { youtube: 'YouTube', soundcloud: 'SoundCloud', mixcloud: 'Mixcloud', nts: 'NTS' };

export interface ParsedLink {
  service: LinkService;
  kind: 'album' | 'track' | 'episode' | 'show' | 'video' | 'mix' | 'unknown';
  /** The service's own id for the album, track or episode, where the link carries one. */
  id: string | null;
  url: string;
  /** For an Apple Podcasts link: the show's id. */
  showId?: string | null;
}

/** Far longer than any link a music service makes. Past it, what was pasted isn't treated as a link. */
const LINK_MAX = 4000;
/** Titles are compared by this much of them, which is all of any real one. */
const TITLE_MAX = 1000;

/** Pulls the first http(s) link out of whatever was pasted (a share sheet often adds words around it). */
export function extractUrl(text: string): string | null {
  const t = text.trim();
  const spotifyUri = /spotify:(album|track|episode|show):([A-Za-z0-9]{22})/.exec(t);
  if (spotifyUri) return `https://open.spotify.com/${spotifyUri[1]}/${spotifyUri[2]}`;
  const m = /https?:\/\/[^\s<>"']+/i.exec(t);
  if (!m) return null;
  // The sentence's own punctuation, not the link's. A loop, since /[).,!?]+$/ rereads every run of it in a long text.
  let end = m[0].length;
  while (').,!?'.includes(m[0][end - 1])) end--;
  return end <= LINK_MAX ? m[0].slice(0, end) : null;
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
    const m = /^\/(?:intl-[a-z-]+\/)?(album|track|episode|show)\/([A-Za-z0-9]{22})/.exec(path);
    if (m) return { service: 'spotify', kind: m[1] as ParsedLink['kind'], id: m[2], url: `https://open.spotify.com/${m[1]}/${m[2]}` };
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

  if (host === 'podcasts.apple.com' || (host === 'itunes.apple.com' && path.includes('/podcast/'))) {
    const show = /\/podcast\/(?:[^/]+\/)?id(\d+)/.exec(path)?.[1] ?? null;
    const episode = u.searchParams.get('i');
    if (episode && /^\d+$/.test(episode)) return { service: 'applePodcasts', kind: 'episode', id: episode, showId: show, url };
    return { service: 'applePodcasts', kind: show ? 'show' : 'unknown', id: null, showId: show, url };
  }
  if (host === 'overcast.fm') {
    if (path.startsWith('/+')) return { service: 'overcast', kind: 'episode', id: null, url };
    const show = /^\/itunes(\d+)/.exec(path)?.[1] ?? null;
    return { service: 'overcast', kind: show ? 'show' : 'unknown', id: null, showId: show, url };
  }
  if (host === 'pca.st' || host === 'pocketcasts.com' || host === 'play.pocketcasts.com') {
    const kind = path.includes('/podcast/') && !path.includes('/episode/') ? 'show' : 'episode';
    // A share link ends in the episode's Pocket Casts id (pca.st/episode/<id>).
    const id = kind === 'episode' ? (/\/episode\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/i.exec(path)?.[1]?.toLowerCase() ?? null) : null;
    return { service: 'pocketCasts', kind, id, url };
  }
  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtu.be') {
    const list = u.searchParams.get('list');
    if (list && list.startsWith('OLAK5uy_')) return { service: 'youtubeMusic', kind: 'album', id: list, url: `https://music.youtube.com/playlist?list=${list}` };
    const video =
      host === 'youtu.be'
        ? /^\/([A-Za-z0-9_-]{11})/.exec(path)?.[1]
        : path === '/watch'
          ? u.searchParams.get('v')
          : /^\/(?:live|shorts|embed)\/([A-Za-z0-9_-]{11})/.exec(path)?.[1];
    if (video && /^[A-Za-z0-9_-]{11}$/.test(video)) return { service: 'youtube', kind: 'video', id: video, url: `https://www.youtube.com/watch?v=${video}` };
    return { service: 'youtubeMusic', kind: 'unknown', id: null, url };
  }
  if (host === 'music.youtube.com') {
    const list = u.searchParams.get('list');
    if (list && list.startsWith('OLAK5uy_')) return { service: 'youtubeMusic', kind: 'album', id: list, url: `https://music.youtube.com/playlist?list=${list}` };
    const browse = /^\/browse\/(MPREb_[A-Za-z0-9_-]+)/.exec(path);
    if (browse) return { service: 'youtubeMusic', kind: 'album', id: browse[1], url };
    return { service: 'youtubeMusic', kind: 'unknown', id: null, url };
  }
  if (host === 'soundcloud.com' || host === 'm.soundcloud.com' || host === 'on.soundcloud.com') {
    const parts = path.split('/').filter(Boolean);
    // A short on.soundcloud.com link is followed to find out what it is; a profile alone is a whole show.
    const kind = host === 'on.soundcloud.com' || parts.length >= 2 ? 'mix' : 'show';
    return { service: 'soundcloud', kind, id: null, url: host === 'm.soundcloud.com' ? url.replace('://m.', '://') : url };
  }
  if (host === 'mixcloud.com' || host === 'm.mixcloud.com') {
    const parts = path.split('/').filter(Boolean);
    return { service: 'mixcloud', kind: parts.length >= 2 ? 'mix' : 'show', id: null, url: `https://www.mixcloud.com/${parts.join('/')}/` };
  }
  if (host === 'nts.live') {
    if (/^\/shows\/[^/]+\/episodes\/[^/]+/.test(path)) return { service: 'nts', kind: 'mix', id: null, url };
    return { service: 'nts', kind: path.startsWith('/shows/') ? 'show' : 'unknown', id: null, url };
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

/** A video's or mix's key: the same however its link was written (tracking, trailing slash, case). */
export function webItemKey(link: ParsedLink): string | null {
  if (link.kind !== 'video' && link.kind !== 'mix') return null;
  if (link.service === 'youtube') return link.id ? `youtube:${link.id}` : null;
  try {
    return `${link.service}:${new URL(link.url).pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return null;
  }
}

/** "Watch on YouTube", "Listen on NTS": the button for a video or mix. */
export function webItemAction(kind: 'video' | 'mix', url: string): string {
  const host = (() => {
    try {
      return new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  })();
  const name = host.includes('youtu') ? 'YouTube' : host.includes('soundcloud') ? 'SoundCloud' : host.includes('mixcloud') ? 'Mixcloud' : host.includes('nts.live') ? 'NTS' : null;
  return `${kind === 'video' ? 'Watch' : 'Listen'} ${name ? `on ${name}` : 'now'}`;
}

export interface AlbumLinks {
  spotify?: string | null;
  appleMusic?: string | null;
  youtubeMusic?: string | null;
  /** An episode's page in Apple Podcasts. */
  applePodcasts?: string | null;
  /** An episode's page in Pocket Casts (pca.st/episode/<id>). */
  pocketCasts?: string | null;
  /** An episode's page in Overcast (overcast.fm/+<id>), which only Overcast's own share button gives. */
  overcast?: string | null;
  /** An episode's audio file, which any browser plays. */
  audio?: string | null;
  /** The link someone pasted from a service the app doesn't open directly (Bandcamp, Tidal...). */
  other?: string | null;
}

export interface OpenLink {
  service: Service | PodcastService;
  url: string;
  /** False for a search link: the service opens on its results for the album, not the album. */
  exact: boolean;
  /** True when it opens the episode's show rather than the episode (Overcast, Pocket Casts). */
  showOnly?: boolean;
  /** For a show-only link: how to find the episode once the show is open. */
  hint?: string;
}

/** An episode link someone pasted from that app, kept in its own field, or in `other` before there was one. */
function pastedEpisodeLink(service: 'overcast' | 'pocketCasts', links: AlbumLinks): string | null {
  for (const url of [links[service], links.other]) {
    if (!url) continue;
    const p = parseMusicLink(url);
    if (p?.service === service && p.kind === 'episode') return url;
  }
  return null;
}

/** What to tell someone whose app can only open the show: the one thing that gets them to the episode. */
export function showOnlyHint(service: 'overcast' | 'pocketCasts', title: string): string {
  const why = service === 'overcast' ? "Overcast can't open a single episode from a link." : "Pocket Casts doesn't have a link to this episode yet.";
  return `${why} Open the show and look for \u201c${title}\u201d in its list.`;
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

/**
 * Where "Open in <podcast app>" goes for an episode. Apple Podcasts and Spotify open the episode when
 * its exact link is known. Pocket Casts has one when the server found the episode in its catalog, and
 * Overcast only when someone pasted one from its share button; without that they open the show (from
 * the Apple id, which both understand) with a hint for finding the episode. Otherwise it's a search, or failing everything, the episode's audio file.
 */
export function episodeLinkFor(
  service: PodcastService,
  ep: { title: string; artist: string; links: AlbumLinks; showId?: string | null },
): OpenLink {
  const q = encodeURIComponent(`${ep.artist} ${ep.title}`.trim());
  const fallback = ep.links.audio ?? ep.links.other ?? null;
  switch (service) {
    case 'applePodcasts':
      if (ep.links.applePodcasts) return { service, url: ep.links.applePodcasts, exact: true };
      return { service, url: `https://podcasts.apple.com/us/search?term=${q}`, exact: false };
    case 'spotify':
      if (ep.links.spotify) return { service, url: ep.links.spotify, exact: true };
      return { service, url: `https://open.spotify.com/search/${q}/episodes`, exact: false };
    case 'overcast': {
      const own = pastedEpisodeLink('overcast', ep.links);
      if (own) return { service, url: own, exact: true };
      if (ep.showId) return { service, url: `https://overcast.fm/itunes${ep.showId}`, exact: false, showOnly: true, hint: showOnlyHint(service, ep.title) };
      return { service, url: fallback ?? `https://overcast.fm/`, exact: false };
    }
    case 'pocketCasts': {
      const own = pastedEpisodeLink('pocketCasts', ep.links);
      if (own) return { service, url: own, exact: true };
      if (ep.showId) return { service, url: `https://pca.st/itunes/${ep.showId}`, exact: false, showOnly: true, hint: showOnlyHint(service, ep.title) };
      return { service, url: fallback ?? `https://pocketcasts.com/`, exact: false };
    }
    case 'youtube':
      return { service, url: `https://www.youtube.com/results?search_query=${q}`, exact: false };
  }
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
    .slice(0, TITLE_MAX)
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s*[([][^)\]]*(edition|remaster|deluxe|version|expanded|anniversary|bonus|mono|stereo)[^)\]]*[)\]]/g, '')
    .replace(/\s+-\s+(single|ep)$/, '')
    .replace(/&/g, 'and')
    // Letters and numbers of any alphabet: Кино and 坂本龍一 are names too.
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}

/** How two names match: 1 for the same, 0.7 when one is inside the other by `within`, 0 for no. A name that's all punctuation (!!!) only matches itself. */
function nameScore(want: string, got: string, within: (longer: string, shorter: string) => boolean): number {
  const [w, g] = [normalizeTitle(want), normalizeTitle(got)];
  if (!w || !g) return want.trim() && want.trim() === got.trim() ? 1 : 0;
  return w === g ? 1 : within(g, w) || within(w, g) ? 0.7 : 0;
}

/** How well a candidate matches a wanted title and artist: 0 (no) to 1 (same normalized strings). */
export function matchScore(want: { title: string; artist: string }, got: { title: string; artist: string }): number {
  const title = nameScore(want.title, got.title, (longer, shorter) => longer.startsWith(shorter));
  const artist = nameScore(want.artist, got.artist, (longer, shorter) => longer.includes(shorter));
  return title * 0.6 + artist * 0.4;
}

/**
 * The one link that opens an album, episode, video or mix in the person's own app: a video or mix on
 * the page it lives on, an episode in their podcast app, an album in their music service. What
 * "Open in <service>" opens, and what another app (dundundun's task) is given to open.
 */
export function openUrlFor(
  album: { kind: 'album' | 'episode' | 'video' | 'mix'; title: string; artist: string; links: AlbumLinks; showId?: string | null },
  me: { service: Service; podcastService: PodcastService },
): string {
  if ((album.kind === 'video' || album.kind === 'mix') && album.links.other) return album.links.other;
  return album.kind === 'episode' ? episodeLinkFor(me.podcastService, album).url : linkFor(me.service, album).url;
}

/**
 * Where to read a track's lyrics: a Genius search for it. The app never shows lyrics itself, since
 * no source of them is both free and licensed; the person reads them on the site that has them.
 */
export function lyricsSearchUrl(artist: string, title: string): string {
  return `https://genius.com/search?q=${encodeURIComponent(`${artist} ${title}`.replace(/\s+/g, ' ').trim())}`;
}

/** Each app's front page, as a web link: on the phone the app takes it if it's installed (the same links "Open in" uses). */
const SERVICE_HOME: Record<Service, string> = {
  spotify: 'https://open.spotify.com/',
  appleMusic: 'https://music.apple.com/',
  youtubeMusic: 'https://music.youtube.com/',
};
const PODCAST_SERVICE_HOME: Record<PodcastService, string> = {
  applePodcasts: 'https://podcasts.apple.com/',
  spotify: 'https://open.spotify.com/',
  overcast: 'https://overcast.fm/',
  pocketCasts: 'https://pocketcasts.com/',
  youtube: 'https://www.youtube.com/',
};
/**
 * Apps whose front page as a web link opens their website and not the app (Pocket Casts' universal links
 * only cover a show or episode), so the phone tries the app's own address first and the web link if it isn't installed.
 */
const PODCAST_SERVICE_APP: Partial<Record<PodcastService, string>> = {
  overcast: 'overcast://',
  pocketCasts: 'pktc://',
};
/** Where a video or mix comes from: there's no one preferred app for these, so Send offers each place. */
const VIDEO_SOURCE_HOMES: { label: string; url: string }[] = [
  { label: 'YouTube', url: 'https://www.youtube.com/' },
  { label: 'SoundCloud', url: 'https://soundcloud.com/' },
  { label: 'Mixcloud', url: 'https://www.mixcloud.com/' },
  { label: 'NTS', url: 'https://www.nts.live/' },
];

/**
 * The apps Send offers to open so someone can find something there, copy its link and paste it back:
 * their own music service for an album, their podcast app for an episode, and each source for a video or mix.
 */
export function findInAppLinks(kind: 'album' | 'episode' | 'video', me: { service: Service; podcastService: PodcastService }): { label: string; url: string; appUrl?: string }[] {
  if (kind === 'video') return VIDEO_SOURCE_HOMES;
  if (kind === 'episode') {
    const appUrl = PODCAST_SERVICE_APP[me.podcastService];
    return [{ label: PODCAST_SERVICE_NAMES[me.podcastService], url: PODCAST_SERVICE_HOME[me.podcastService], ...(appUrl ? { appUrl } : {}) }];
  }
  return [{ label: SERVICE_NAMES[me.service], url: SERVICE_HOME[me.service] }];
}
