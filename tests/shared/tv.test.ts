import { describe, expect, it } from 'vitest';
import { youtubeId } from '../../shared/embed.ts';
import type { AlbumLinks } from '../../shared/links.ts';
import { readTv, tvPage } from '../../shared/tv.ts';

const pick = (kind: 'album' | 'episode' | 'video' | 'mix', other: string | null) => ({ kind, links: { other } as AlbumLinks });

describe('youtubeId', () => {
  it('finds the video a pick is, and nothing for the rest', () => {
    expect(youtubeId(pick('video', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'))).toBe('dQw4w9WgXcQ');
    expect(youtubeId(pick('mix', 'https://youtu.be/dQw4w9WgXcQ'))).toBe('dQw4w9WgXcQ');
    expect(youtubeId(pick('mix', 'https://soundcloud.com/forss/flickermood'))).toBeNull();
    expect(youtubeId(pick('album', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ'))).toBeNull();
    expect(youtubeId(pick('video', null))).toBeNull();
  });
});

describe('the page behind the TV', () => {
  it('is given the video and a whole second to start from', () => {
    expect(tvPage('https://recordmendations.com/', 'dQw4w9WgXcQ', 61.8)).toBe('https://recordmendations.com/tv.html?v=dQw4w9WgXcQ&t=61');
    expect(tvPage('/', 'a&b', -3)).toBe('/tv.html?v=a%26b&t=0');
  });
  it('is read whether it speaks to the phone or the web', () => {
    const now = { playing: true, t: 3.5, length: 90, ended: false };
    expect(readTv({ tv: 'now', ...now })).toEqual({ now });
    expect(readTv(JSON.stringify({ tv: 'now', ...now }))).toEqual({ now });
    expect(readTv({ tv: 'failed', code: 150 })).toEqual({ failed: 150 });
  });
  it('never passes on something that is not a time', () => {
    expect(readTv({ tv: 'now', playing: 'yes', t: NaN, length: null })).toEqual({ now: { playing: false, t: 0, length: 0, ended: false } });
  });
  it('ignores everything else that posts messages', () => {
    for (const other of [null, 7, 'hello', '{"event":"onReady"}', { type: 'open', path: '/' }, { tv: 'what' }]) expect(readTv(other)).toBeNull();
  });
});
