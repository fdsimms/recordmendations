import { describe, expect, it } from 'vitest';
import { formatClock, playerFor, resumeAt, secondsAt } from '../../shared/embed.ts';
import type { AlbumLinks } from '../../shared/links.ts';

const SPOTIFY_ALBUM = 'https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK';
const SPOTIFY_EPISODE = 'https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk';
const APPLE_EPISODE = 'https://podcasts.apple.com/us/podcast/radiolab/id152249110?i=1000123456';
const me = { service: 'spotify', podcastService: 'applePodcasts' } as const;
const pick = (kind: 'album' | 'episode' | 'video' | 'mix', links: AlbumLinks) => ({ kind, links });

describe('playerFor, albums', () => {
  it('embeds the album in the person\'s own service', () => {
    expect(playerFor(pick('album', { spotify: SPOTIFY_ALBUM }), me)).toMatchObject({ type: 'embed', source: 'Spotify', src: 'https://open.spotify.com/embed/album/5vkqYmiPBYLaalcmjujWxK' });
    expect(playerFor(pick('album', { appleMusic: 'https://music.apple.com/us/album/in-rainbows/1109714933' }), { ...me, service: 'appleMusic' })).toMatchObject({
      source: 'Apple Music', src: 'https://embed.music.apple.com/us/album/in-rainbows/1109714933',
    });
  });

  it('plays a YouTube Music album as its playlist, and not a browse id', () => {
    const player = playerFor(pick('album', { youtubeMusic: 'https://music.youtube.com/playlist?list=OLAK5uy_abc123' }), { ...me, service: 'youtubeMusic' });
    expect(player).toMatchObject({ type: 'embed', src: 'https://www.youtube-nocookie.com/embed/videoseries?list=OLAK5uy_abc123&playsinline=1' });
    expect(playerFor(pick('album', { youtubeMusic: 'https://music.youtube.com/browse/MPREb_abc' }), { ...me, service: 'youtubeMusic' })).toBeNull();
  });

  it('does not embed a service the person does not use, or an album with no exact link', () => {
    expect(playerFor(pick('album', { spotify: SPOTIFY_ALBUM }), { ...me, service: 'appleMusic' })).toBeNull();
    expect(playerFor(pick('album', {}), me)).toBeNull();
  });
});

describe('playerFor, episodes', () => {
  it('plays an episode\'s audio file in our own player, whatever else it has', () => {
    expect(playerFor(pick('episode', { audio: 'https://cdn.example.com/ep.mp3', applePodcasts: APPLE_EPISODE }), me)).toEqual({ type: 'audio', url: 'https://cdn.example.com/ep.mp3' });
  });

  it('falls back to the person\'s podcast app\'s player, then the other one', () => {
    const links = { applePodcasts: APPLE_EPISODE, spotify: SPOTIFY_EPISODE };
    expect(playerFor(pick('episode', links), me)).toMatchObject({ source: 'Apple Podcasts', src: expect.stringContaining('embed.podcasts.apple.com') });
    expect(playerFor(pick('episode', links), { ...me, podcastService: 'spotify' })).toMatchObject({ source: 'Spotify', src: 'https://open.spotify.com/embed/episode/4rOoJ6Egrf8K2IrywzwOMk' });
    expect(playerFor(pick('episode', { spotify: SPOTIFY_EPISODE }), me)).toMatchObject({ source: 'Spotify' });
  });

  it('has no player for a show-only or search-only episode', () => {
    expect(playerFor(pick('episode', { overcast: 'https://overcast.fm/+abc' }), me)).toBeNull();
    expect(playerFor(pick('episode', { applePodcasts: 'https://podcasts.apple.com/us/podcast/radiolab/id152249110' }), me)).toBeNull();
  });
});

describe('playerFor, videos and mixes', () => {
  it('plays a YouTube video in YouTube\'s own player', () => {
    expect(playerFor(pick('video', { other: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }), me)).toMatchObject({ source: 'YouTube', src: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?playsinline=1&rel=0' });
  });

  it('plays SoundCloud and Mixcloud mixes, but not NTS', () => {
    expect(playerFor(pick('mix', { other: 'https://soundcloud.com/floating-points/rooftop' }), me)).toMatchObject({
      source: 'SoundCloud', src: expect.stringContaining('url=https%3A%2F%2Fsoundcloud.com%2Ffloating-points%2Frooftop'),
    });
    expect(playerFor(pick('mix', { other: 'https://www.mixcloud.com/nts/some-show/' }), me)).toMatchObject({ source: 'Mixcloud', src: expect.stringContaining('feed=%2Fnts%2Fsome-show%2F') });
    expect(playerFor(pick('mix', { other: 'https://www.nts.live/shows/x/episodes/y' }), me)).toBeNull();
  });
});

describe('formatClock and resumeAt', () => {
  it('formats minutes and hours', () => {
    expect(formatClock(760)).toBe('12:40');
    expect(formatClock(3909)).toBe('1:05:09');
    expect(formatClock(-3)).toBe('0:00');
    expect(formatClock(NaN)).toBe('0:00');
  });

  it('resumes where it was left, unless at the very start or nearly finished', () => {
    expect(resumeAt(760, 3600)).toBe(760);
    expect(resumeAt(3, 3600)).toBe(0);
    expect(resumeAt(3595, 3600)).toBe(0);
    expect(resumeAt(500, 0)).toBe(500);
  });
});

describe('secondsAt', () => {
  it('reads the place under the finger, held to the ends of the bar', () => {
    expect(secondsAt(50, 200, 154)).toBe(38.5);
    expect(secondsAt(-20, 200, 154)).toBe(0);
    expect(secondsAt(260, 200, 154)).toBe(154);
    expect(secondsAt(50, 0, 154)).toBe(0);
  });
});
