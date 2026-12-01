import { describe, expect, it } from 'vitest';
import { artworkAt, extractUrl, linkFor, matchScore, normalizeTitle, parseMusicLink } from '../../shared/links.ts';

describe('parseMusicLink', () => {
  it('reads Spotify album and track links, with or without a locale or tracking', () => {
    expect(parseMusicLink('https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK?si=abc')).toEqual({
      service: 'spotify', kind: 'album', id: '5vkqYmiPBYLaalcmjujWxK', url: 'https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK',
    });
    expect(parseMusicLink('https://open.spotify.com/intl-de/track/2nTsKOXIVGDf2iPeVQO2Gm')?.kind).toBe('track');
    expect(parseMusicLink('spotify:album:5vkqYmiPBYLaalcmjujWxK')?.id).toBe('5vkqYmiPBYLaalcmjujWxK');
  });

  it('finds the link inside shared text', () => {
    expect(extractUrl('Check this out! https://music.apple.com/us/album/in-rainbows/1109714933.')).toBe('https://music.apple.com/us/album/in-rainbows/1109714933');
  });

  it('reads Apple Music album and song links', () => {
    expect(parseMusicLink('https://music.apple.com/us/album/in-rainbows/1109714933')).toMatchObject({ service: 'appleMusic', kind: 'album', id: '1109714933' });
    expect(parseMusicLink('https://music.apple.com/us/album/in-rainbows/1109714933?i=1109715066')).toMatchObject({ kind: 'track', id: '1109715066' });
    expect(parseMusicLink('https://itunes.apple.com/us/album/id1109714933')).toMatchObject({ kind: 'album', id: '1109714933' });
  });

  it('reads YouTube Music albums and other stores', () => {
    expect(parseMusicLink('https://music.youtube.com/playlist?list=OLAK5uy_abc123')).toMatchObject({ service: 'youtubeMusic', kind: 'album' });
    expect(parseMusicLink('https://artist.bandcamp.com/album/some-record')).toMatchObject({ service: 'bandcamp', kind: 'album' });
    expect(parseMusicLink('https://tidal.com/browse/album/123456')).toMatchObject({ service: 'tidal', kind: 'album', id: '123456' });
    expect(parseMusicLink('https://example.com/whatever')).toMatchObject({ service: 'other' });
  });

  it('gives nothing for text with no link', () => {
    expect(parseMusicLink('in rainbows')).toBeNull();
  });
});

describe('linkFor', () => {
  const album = { title: 'In Rainbows', artist: 'Radiohead', links: { appleMusic: 'https://music.apple.com/us/album/in-rainbows/1109714933' } };
  it('uses the exact link when there is one', () => {
    expect(linkFor('appleMusic', album)).toEqual({ service: 'appleMusic', url: album.links.appleMusic, exact: true });
  });
  it('falls back to a search for the artist and title', () => {
    expect(linkFor('spotify', album)).toEqual({ service: 'spotify', url: 'https://open.spotify.com/search/Radiohead%20In%20Rainbows', exact: false });
    expect(linkFor('youtubeMusic', album).url).toBe('https://music.youtube.com/search?q=Radiohead%20In%20Rainbows');
  });
});

describe('matching', () => {
  it('ignores edition notes, case and punctuation', () => {
    expect(normalizeTitle('Abbey Road (Remastered 2019)')).toBe('abbey road');
    expect(normalizeTitle('Simon & Garfunkel')).toBe('simon and garfunkel');
    expect(matchScore({ title: 'In Rainbows', artist: 'Radiohead' }, { title: 'In Rainbows (Deluxe Edition)', artist: 'Radiohead' })).toBe(1);
    expect(matchScore({ title: 'In Rainbows', artist: 'Radiohead' }, { title: 'OK Computer', artist: 'Radiohead' })).toBe(0.4);
  });

  it('resizes Apple artwork', () => {
    expect(artworkAt('https://is1-ssl.mzstatic.com/image/thumb/a/b/634904032463.png/100x100bb.jpg', 600)).toBe('https://is1-ssl.mzstatic.com/image/thumb/a/b/634904032463.png/600x600bb.jpg');
  });
});
