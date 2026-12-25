import { describe, expect, it } from 'vitest';
import { type AlbumLinks, artworkAt, lyricsSearchUrl, defaultPodcastService, episodeLinkFor, extractUrl, findInAppLinks, linkFor, matchScore, openUrlFor, normalizeTitle, parseMusicLink, webItemAction, webItemKey } from '../../shared/links.ts';
import { ONE_PASS_MS, took } from '../../server/test/took.ts';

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

  it('gives nothing for a link far longer than any real one, and answers a long text quickly', () => {
    const link = (length: number) => 'https://artist.bandcamp.com/album/'.padEnd(length, 'x');
    expect(parseMusicLink(link(4000))?.service).toBe('bandcamp');
    expect(parseMusicLink(link(4001))).toBeNull();
    // Show notes shared along with a link can be long: the link in them is still found.
    expect(extractUrl(`${'Words about the show. '.repeat(1000)}https://pca.st/abc123.`)).toBe('https://pca.st/abc123');
    expect(took(() => extractUrl(`https://pca.st/${'.'.repeat(60_000)}x`))).toBeLessThan(ONE_PASS_MS);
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

  it('tells titles in any alphabet apart', () => {
    expect(normalizeTitle('Группа крови (Remastered)')).toBe('группа крови');
    expect(matchScore({ title: 'Группа крови', artist: 'Кино' }, { title: 'Группа Крови', artist: 'КИНО' })).toBe(1);
    expect(matchScore({ title: 'Группа крови', artist: 'Кино' }, { title: 'Звезда по имени Солнце', artist: 'Аквариум' })).toBe(0);
    expect(matchScore({ title: 'ภูมิแพ้กรุงเทพ', artist: 'ป้าง' }, { title: 'คนมีเสน่ห์', artist: 'ป้าง' })).toBe(0.4);
    // A name that's all punctuation still matches itself, and nothing else.
    expect(matchScore({ title: '!!!', artist: '!!!' }, { title: '!!!', artist: '!!!' })).toBe(1);
    expect(matchScore({ title: '!!!', artist: '!!!' }, { title: '???', artist: '???' })).toBe(0);
  });

  it('compares long titles quickly', () => {
    expect(took(() => normalizeTitle('mono('.repeat(1000)))).toBeLessThan(ONE_PASS_MS);
  });

  it('resizes Apple artwork', () => {
    expect(artworkAt('https://is1-ssl.mzstatic.com/image/thumb/a/b/634904032463.png/100x100bb.jpg', 600)).toBe('https://is1-ssl.mzstatic.com/image/thumb/a/b/634904032463.png/600x600bb.jpg');
  });
});

describe('podcast links', () => {
  it('reads Apple Podcasts episode and show links', () => {
    expect(parseMusicLink('https://podcasts.apple.com/us/podcast/bliss/id152249110?i=1000804397805')).toMatchObject({
      service: 'applePodcasts', kind: 'episode', id: '1000804397805', showId: '152249110',
    });
    expect(parseMusicLink('https://podcasts.apple.com/us/podcast/radiolab/id152249110')).toMatchObject({ kind: 'show', showId: '152249110' });
  });

  it('reads Spotify, Overcast and Pocket Casts episode links', () => {
    expect(parseMusicLink('https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk?si=1')).toMatchObject({ service: 'spotify', kind: 'episode', id: '4rOoJ6Egrf8K2IrywzwOMk' });
    expect(parseMusicLink('https://open.spotify.com/show/2mTUnDkuKUkhiueKcVWoP0')).toMatchObject({ kind: 'show' });
    expect(parseMusicLink('https://overcast.fm/+AbCdEfG')).toMatchObject({ service: 'overcast', kind: 'episode' });
    expect(parseMusicLink('https://pca.st/episode/0a1b2c3d')).toMatchObject({ service: 'pocketCasts', kind: 'episode', id: null });
    expect(parseMusicLink('https://pca.st/episode/af8af36d-609a-4757-8831-1c5f0a70b5ab')).toMatchObject({ service: 'pocketCasts', kind: 'episode', id: 'af8af36d-609a-4757-8831-1c5f0a70b5ab' });
  });

  it('opens an episode in each podcast app as well as that app allows', () => {
    const ep = { title: 'Bliss', artist: 'Radiolab', showId: '152249110', links: { applePodcasts: 'https://podcasts.apple.com/us/podcast/bliss/id152249110?i=1000804397805', audio: 'https://audio.example/bliss.mp3' } };
    expect(episodeLinkFor('applePodcasts', ep)).toMatchObject({ exact: true, url: ep.links.applePodcasts });
    expect(episodeLinkFor('spotify', ep)).toMatchObject({ exact: false, url: 'https://open.spotify.com/search/Radiolab%20Bliss/episodes' });
    expect(episodeLinkFor('overcast', ep)).toMatchObject({ showOnly: true, url: 'https://overcast.fm/itunes152249110' });
    expect(episodeLinkFor('pocketCasts', ep)).toMatchObject({ showOnly: true, url: 'https://pca.st/itunes/152249110' });
    expect(episodeLinkFor('youtube', ep).url).toBe('https://www.youtube.com/results?search_query=Radiolab%20Bliss');
    // Not in the Apple catalog: Overcast falls back to the audio file.
    expect(episodeLinkFor('overcast', { ...ep, showId: null }).url).toBe('https://audio.example/bliss.mp3');
  });

  it('opens the exact episode in Pocket Casts or Overcast when its link is known, and says how to find it when not', () => {
    const ep = { title: 'Bliss', artist: 'Radiolab', showId: '152249110', links: {} as AlbumLinks };
    expect(episodeLinkFor('overcast', ep).hint).toBe("Overcast can't open a single episode from a link. Open the show and look for \u201cBliss\u201d in its list.");
    expect(episodeLinkFor('pocketCasts', ep).hint).toBe("Pocket Casts doesn't have a link to this episode yet. Open the show and look for \u201cBliss\u201d in its list.");
    const pc = 'https://pca.st/episode/af8af36d-609a-4757-8831-1c5f0a70b5ab';
    expect(episodeLinkFor('pocketCasts', { ...ep, links: { pocketCasts: pc } })).toEqual({ service: 'pocketCasts', url: pc, exact: true });
    // A link saved before Pocket Casts and Overcast had a field of their own is in `other`.
    expect(episodeLinkFor('pocketCasts', { ...ep, links: { other: pc } })).toMatchObject({ exact: true, url: pc });
    expect(episodeLinkFor('overcast', { ...ep, links: { overcast: 'https://overcast.fm/+AbCdEfG' } })).toMatchObject({ exact: true, url: 'https://overcast.fm/+AbCdEfG' });
    // A pasted link from another app doesn't open in this one.
    expect(episodeLinkFor('overcast', { ...ep, links: { other: pc } })).toMatchObject({ showOnly: true });
  });

  it('picks a podcast app to match the music service', () => {
    expect(defaultPodcastService('spotify')).toBe('spotify');
    expect(defaultPodcastService('appleMusic')).toBe('applePodcasts');
    expect(defaultPodcastService('youtubeMusic')).toBe('youtube');
  });
});

describe('video and mix links', () => {
  it('reads YouTube videos however they are written, and keeps YouTube Music albums as albums', () => {
    for (const u of ['https://www.youtube.com/watch?v=QrR_gm6RqCo&t=30s', 'https://youtu.be/QrR_gm6RqCo?si=x', 'https://m.youtube.com/watch?v=QrR_gm6RqCo', 'https://www.youtube.com/live/QrR_gm6RqCo']) {
      expect(parseMusicLink(u)).toEqual({ service: 'youtube', kind: 'video', id: 'QrR_gm6RqCo', url: 'https://www.youtube.com/watch?v=QrR_gm6RqCo' });
    }
    expect(parseMusicLink('https://www.youtube.com/playlist?list=OLAK5uy_abc')).toMatchObject({ service: 'youtubeMusic', kind: 'album' });
  });

  it('reads SoundCloud, Mixcloud and NTS mixes, and tells a whole profile or show apart', () => {
    expect(parseMusicLink('https://soundcloud.com/forss/flickermood')).toMatchObject({ service: 'soundcloud', kind: 'mix' });
    expect(parseMusicLink('https://soundcloud.com/forss')).toMatchObject({ kind: 'show' });
    expect(parseMusicLink('https://on.soundcloud.com/AbC123')).toMatchObject({ service: 'soundcloud', kind: 'mix' });
    expect(parseMusicLink('https://www.mixcloud.com/spartacus/party-time')).toMatchObject({ service: 'mixcloud', kind: 'mix', url: 'https://www.mixcloud.com/spartacus/party-time/' });
    expect(parseMusicLink('https://www.nts.live/shows/floating-points/episodes/floating-points-21st-september-2026')).toMatchObject({ service: 'nts', kind: 'mix' });
    expect(parseMusicLink('https://www.nts.live/shows/floating-points')).toMatchObject({ service: 'nts', kind: 'show' });
  });

  it('keys a video or mix the same however its link was written', () => {
    expect(webItemKey(parseMusicLink('https://youtu.be/QrR_gm6RqCo')!)).toBe('youtube:QrR_gm6RqCo');
    expect(webItemKey(parseMusicLink('https://soundcloud.com/Forss/Flickermood/')!)).toBe(webItemKey(parseMusicLink('https://soundcloud.com/forss/flickermood?utm_source=x')!));
    expect(webItemKey(parseMusicLink('https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK')!)).toBeNull();
  });

  it('names the button for where it plays', () => {
    expect(webItemAction('video', 'https://www.youtube.com/watch?v=QrR_gm6RqCo')).toBe('Watch on YouTube');
    expect(webItemAction('mix', 'https://www.nts.live/shows/x/episodes/y')).toBe('Listen on NTS');
  });
});

describe('openUrlFor', () => {
  const me = { service: 'spotify' as const, podcastService: 'applePodcasts' as const };
  const links = { spotify: 'https://open.spotify.com/album/1', applePodcasts: 'https://podcasts.apple.com/p?i=2', other: 'https://youtu.be/x' };

  it('opens an album in their music service, or a search there', () => {
    expect(openUrlFor({ kind: 'album', title: 'Blue', artist: 'Joni', links }, me)).toBe('https://open.spotify.com/album/1');
    expect(openUrlFor({ kind: 'album', title: 'Blue', artist: 'Joni', links: {} }, me)).toBe('https://open.spotify.com/search/Joni%20Blue');
  });

  it('opens an episode in their podcast app', () => {
    expect(openUrlFor({ kind: 'episode', title: 'Colors', artist: 'Radiolab', links }, me)).toBe('https://podcasts.apple.com/p?i=2');
  });

  it('opens a video or mix on the page it lives on, the same for everyone', () => {
    expect(openUrlFor({ kind: 'video', title: 'Tiny Desk', artist: 'NPR', links }, me)).toBe('https://youtu.be/x');
  });
});

describe('lyricsSearchUrl', () => {
  it('searches Genius for the artist and the track', () => {
    expect(lyricsSearchUrl('Joni Mitchell', 'A Case of You')).toBe('https://genius.com/search?q=Joni%20Mitchell%20A%20Case%20of%20You');
    expect(lyricsSearchUrl('  Björk ', 'Hyperballad  ')).toBe('https://genius.com/search?q=Bj%C3%B6rk%20Hyperballad');
  });
});

describe('findInAppLinks', () => {
  const me = { service: 'appleMusic', podcastService: 'overcast' } as const;
  it("offers the person's own music service for an album and podcast app for an episode", () => {
    expect(findInAppLinks('album', me)).toEqual([{ label: 'Apple Music', url: 'https://music.apple.com/' }]);
    expect(findInAppLinks('episode', me)).toEqual([{ label: 'Overcast', url: 'https://overcast.fm/', appUrl: 'overcast://' }]);
  });
  it('offers every source for a video or mix', () => {
    expect(findInAppLinks('episode', { ...me, podcastService: 'pocketCasts' })).toEqual([{ label: 'Pocket Casts', url: 'https://pocketcasts.com/', appUrl: 'pktc://' }]);
    expect(findInAppLinks('video', me).map((a) => a.label)).toEqual(['YouTube', 'SoundCloud', 'Mixcloud', 'NTS']);
  });
});
