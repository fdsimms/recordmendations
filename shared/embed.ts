/**
 * What plays inside the app for a pick, and where. An episode with an audio file plays in our own
 * player (`audio`: background playback, lock screen, resume). Everything else plays in the service's
 * own embedded player (`embed`), which is a web page: it stops when the app is backgrounded, and an
 * album or episode there plays in full only for someone signed in to that service in the app.
 * A pick with neither (a search link, NTS, a show-only link) returns null and keeps "Open in...".
 * Pure, so the rules are tested; the screens only draw what this says.
 */
import { parseMusicLink, type AlbumLinks, type PodcastService, type Service } from './links.ts';

export type Player =
  | { type: 'audio'; url: string }
  | {
      type: 'embed';
      /** The embedded page's address. */
      src: string;
      /** Whose player it is, for "Plays from YouTube". */
      source: string;
      /** A fixed height, or a width to height ratio for a video. */
      height?: number;
      ratio?: number;
    };

interface Playable {
  kind: 'album' | 'episode' | 'video' | 'mix';
  links: AlbumLinks;
}

const embedUrl = (url: string, from: string, to: string): string | null => {
  try {
    const u = new URL(url);
    if (u.hostname !== from) return null;
    u.hostname = to;
    return u.toString();
  } catch {
    return null;
  }
};

/** A Spotify album or episode link as its embedded player. */
function spotifyEmbed(url: string, kind: 'album' | 'episode'): Player | null {
  const p = parseMusicLink(url);
  if (!p || p.service !== 'spotify' || p.kind !== kind || !p.id) return null;
  return { type: 'embed', src: `https://open.spotify.com/embed/${kind}/${p.id}`, source: 'Spotify', height: kind === 'album' ? 352 : 232 };
}

function playerForEpisode(links: AlbumLinks, podcastService: PodcastService): Player | null {
  if (links.audio) return { type: 'audio', url: links.audio };
  const apple = (): Player | null => {
    const p = links.applePodcasts ? parseMusicLink(links.applePodcasts) : null;
    const src = p?.service === 'applePodcasts' && p.kind === 'episode' && links.applePodcasts ? embedUrl(links.applePodcasts, 'podcasts.apple.com', 'embed.podcasts.apple.com') : null;
    return src ? { type: 'embed', src, source: 'Apple Podcasts', height: 175 } : null;
  };
  const spotify = () => (links.spotify ? spotifyEmbed(links.spotify, 'episode') : null);
  // The person's own podcast app first, then the other one that has a player.
  return (podcastService === 'spotify' ? spotify() ?? apple() : apple() ?? spotify());
}

function playerForAlbum(links: AlbumLinks, service: Service): Player | null {
  if (service === 'spotify') return links.spotify ? spotifyEmbed(links.spotify, 'album') : null;
  if (service === 'appleMusic') {
    const src = links.appleMusic ? embedUrl(links.appleMusic, 'music.apple.com', 'embed.music.apple.com') : null;
    return src ? { type: 'embed', src, source: 'Apple Music', height: 450 } : null;
  }
  // YouTube Music's album is a playlist (OLAK5uy_...), which YouTube's player can play whole.
  const p = links.youtubeMusic ? parseMusicLink(links.youtubeMusic) : null;
  const list = p?.kind === 'album' && p.id?.startsWith('OLAK5uy_') ? p.id : null;
  return list ? { type: 'embed', src: `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(list)}&playsinline=1`, source: 'YouTube Music', ratio: 16 / 9 } : null;
}

/** The YouTube video a pick is, or null when it's anything else. */
export function youtubeId({ kind, links }: Playable): string | null {
  const p = (kind === 'video' || kind === 'mix') && links.other ? parseMusicLink(links.other) : null;
  return p?.service === 'youtube' ? p.id : null;
}

function playerForWeb(kind: 'video' | 'mix', links: AlbumLinks): Player | null {
  const p = links.other ? parseMusicLink(links.other) : null;
  if (!p) return null;
  const video = youtubeId({ kind, links });
  if (video) return { type: 'embed', src: `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video)}?playsinline=1&rel=0`, source: 'YouTube', ratio: 16 / 9 };
  if (kind !== 'mix') return null;
  if (p.service === 'soundcloud') return { type: 'embed', src: `https://w.soundcloud.com/player/?url=${encodeURIComponent(p.url)}&visual=false&show_comments=false`, source: 'SoundCloud', height: 166 };
  if (p.service === 'mixcloud') {
    try {
      return { type: 'embed', src: `https://www.mixcloud.com/widget/iframe/?hide_cover=1&feed=${encodeURIComponent(new URL(p.url).pathname)}`, source: 'Mixcloud', height: 120 };
    } catch {
      return null;
    }
  }
  return null;
}

/** What plays inside the app for this pick, for this person's own services. Null: only "Open in...". */
export function playerFor(album: Playable, me: { service: Service; podcastService: PodcastService }): Player | null {
  switch (album.kind) {
    case 'episode':
      return playerForEpisode(album.links, me.podcastService);
    case 'album':
      return playerForAlbum(album.links, me.service);
    default:
      return playerForWeb(album.kind, album.links);
  }
}

/** "12:40" or "1:05:09". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** The place in the song under a finger `x` along a bar `width` wide. Past either end is that end. */
export function secondsAt(x: number, width: number, duration: number): number {
  return width > 0 ? Math.min(1, Math.max(0, x / width)) * duration : 0;
}

/** Where an episode picks up: where it was left, unless that was the very start or nearly the end. */
export function resumeAt(position: number, duration: number): number {
  if (!(position > 5)) return 0;
  if (duration > 0 && position > duration - 15) return 0;
  return position;
}
