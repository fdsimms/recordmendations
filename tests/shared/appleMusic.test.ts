import { describe, expect, it } from 'vitest';
import { appleAlbumId, appleAlbumsFrom, applePlayback, artworkAt, cleanListening, currentTrackIndex, mergeAlbums } from '../../shared/appleMusic.ts';

const art = 'https://is1-ssl.mzstatic.com/image/thumb/Music/abc/{w}x{h}bb.jpg';
const item = (id: string, type: string, name?: string, artistName?: string) => ({ id, type, attributes: { ...(name ? { name } : {}), ...(artistName ? { artistName } : {}), artwork: { url: art } } });

describe('appleAlbumsFrom', () => {
  it('reads catalog albums and fills in the artwork size', () => {
    const json = JSON.stringify({ data: [item('1623447658', 'albums', 'Dance Fever', 'Florence + the Machine')] });
    expect(appleAlbumsFrom(json)).toEqual([{ appleId: '1623447658', title: 'Dance Fever', artist: 'Florence + the Machine', artworkUrl: 'https://is1-ssl.mzstatic.com/image/thumb/Music/abc/300x300bb.jpg' }]);
  });

  it('skips stations, playlists, library items and anything without a name', () => {
    const json = JSON.stringify({ data: [item('ra.1498157166', 'stations', 'Station'), item('900', 'playlists', 'Mix'), item('i.AbCd', 'library-albums', 'Mine'), item('901', 'albums'), item('902', 'albums', 'Kept', 'Band')] });
    expect(appleAlbumsFrom(json).map((a) => a.appleId)).toEqual(['902']);
  });

  it('returns nothing for a reply it cannot read', () => {
    expect(appleAlbumsFrom('not json')).toEqual([]);
    expect(appleAlbumsFrom('{}')).toEqual([]);
    expect(appleAlbumsFrom('{"errors":[{"status":"403"}]}')).toEqual([]);
  });
});

describe('artworkAt', () => {
  it('only accepts https', () => {
    expect(artworkAt('http://x.example/{w}x{h}.jpg')).toBeNull();
    expect(artworkAt(42)).toBeNull();
    expect(artworkAt('https://x.example/{w}x{h}.jpg', 100)).toBe('https://x.example/100x100.jpg');
  });
});

describe('mergeAlbums', () => {
  const a = (n: number) => ({ appleId: String(n), title: `A${n}`, artist: '', artworkUrl: null });
  it('keeps each album once, in order, up to the limit', () => {
    expect(mergeAlbums([[a(1), a(2)], [a(2), a(3)]]).map((x) => x.appleId)).toEqual(['1', '2', '3']);
    expect(mergeAlbums([[a(1), a(2), a(3)]], 2)).toHaveLength(2);
  });
});

describe('cleanListening', () => {
  it('drops entries that are not albums and trims the rest', () => {
    const out = cleanListening([{ appleId: '7', title: '  Spaced  ', artist: 'x', artworkUrl: null }, { appleId: 'x', title: 'No' }, null, 5]);
    expect(out).toEqual([{ appleId: '7', title: 'Spaced', artist: 'x', artworkUrl: null }]);
    expect(cleanListening({})).toBeNull();
  });
});

describe('appleAlbumId', () => {
  it('reads the catalog id from an album link', () => {
    expect(appleAlbumId('https://music.apple.com/us/album/on-the-beach/1440839421')).toBe('1440839421');
  });
  it('has none for a search link, a missing link or a song link with no album', () => {
    expect(appleAlbumId('https://music.apple.com/us/search?term=neil+young')).toBeNull();
    expect(appleAlbumId(null)).toBeNull();
    expect(appleAlbumId('https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK')).toBeNull();
  });
});

describe('applePlayback', () => {
  it('plays in the app once Apple Music is allowed, offers it before, and embeds otherwise', () => {
    expect(applePlayback('1', 'authorized')).toBe('native');
    expect(applePlayback('1', 'notDetermined')).toBe('offer');
    for (const access of ['denied', 'restricted', 'unavailable'] as const) expect(applePlayback('1', access)).toBe('embed');
  });
  it('always embeds an album with no catalog id', () => {
    expect(applePlayback(null, 'authorized')).toBe('embed');
  });
});

describe('currentTrackIndex', () => {
  const titles = ['Walk On', 'See the Sky About To Rain', 'Revolution Blues', 'Walk On'];
  it('matches a title regardless of case and punctuation', () => {
    expect(currentTrackIndex(titles, 'see the sky about to rain')).toBe(1);
    expect(currentTrackIndex(titles, 'Revolution Blues!')).toBe(2);
  });
  it('matches a title Apple has added to', () => {
    expect(currentTrackIndex(titles, 'Revolution Blues (Remastered)')).toBe(2);
  });
  it('prefers the track last tapped when titles repeat', () => {
    expect(currentTrackIndex(titles, 'Walk On')).toBe(0);
    expect(currentTrackIndex(titles, 'Walk On', 3)).toBe(3);
  });
  it('takes the next of them after the track that was playing', () => {
    expect(currentTrackIndex(titles, 'Walk On', 2)).toBe(3);
  });
  it('is -1 when nothing matches or nothing is playing', () => {
    expect(currentTrackIndex(titles, 'Motion Pictures')).toBe(-1);
    expect(currentTrackIndex(titles, '')).toBe(-1);
  });
});
