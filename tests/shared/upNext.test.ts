import { describe, expect, it } from 'vitest';
import { addPicks, AHEAD_MAX, albumsAhead, appleAlbum, type AppleRead, appleStep, EMPTY, followTo, havePlayed, movePick, played, PLAYED_MAX, standing, type UpNextList, type UpNextPick, waitingLine, wayToPlay, without, wrappedLine } from '../../shared/upNext.ts';

const APPLE = { service: 'appleMusic', podcastService: 'applePodcasts' } as const;
const SPOTIFY = { service: 'spotify', podcastService: 'spotify' } as const;

const album = (n: number, extra: Partial<UpNextPick> = {}): UpNextPick => ({
  recId: `a${n}`,
  kind: 'album',
  title: `Album ${n}`,
  artist: 'Someone',
  artworkUrl: null,
  links: { appleMusic: `https://music.apple.com/us/album/x/${1000 + n}`, spotify: `https://open.spotify.com/album/${n}`.padEnd(56, 'x') },
  lastSong: `Last ${n}`,
  ...extra,
});
const episode: UpNextPick = { recId: 'e1', kind: 'episode', title: 'An episode', artist: 'A show', artworkUrl: null, links: { audio: 'https://audio.example/1.mp3' } };
const video: UpNextPick = { recId: 'v1', kind: 'video', title: 'A video', artist: 'A channel', artworkUrl: null, links: { other: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' } };
const list = (...items: UpNextPick[]): UpNextList => ({ items, played: [] });
const ids = (l: { recId: string }[]) => l.map((p) => p.recId);

describe('how a pick plays', () => {
  it('plays an episode with a file, and an album through Apple Music once that is allowed', () => {
    expect(wayToPlay(episode, SPOTIFY, 'unavailable')).toEqual({ by: 'episode', url: 'https://audio.example/1.mp3' });
    expect(wayToPlay(album(1), APPLE, 'authorized')).toEqual({ by: 'album', albumId: '1001' });
  });
  it('waits for the person where a button cannot start it', () => {
    expect(wayToPlay(album(1), APPLE, 'notDetermined')).toEqual({ by: 'you', to: 'hear' });
    expect(wayToPlay(album(1), APPLE, 'unavailable')).toEqual({ by: 'you', to: 'hear' });
    expect(wayToPlay(video, APPLE, 'authorized')).toEqual({ by: 'you', to: 'watch' });
    expect(wayToPlay({ ...album(1), links: {} }, SPOTIFY, 'authorized')).toEqual({ by: 'you', to: 'open' });
  });
  it('says what pressing play does', () => {
    expect(waitingLine(wayToPlay(video, APPLE, 'authorized'), video.artist)).toBe('Press play to watch it');
    expect(waitingLine(wayToPlay(episode, APPLE, 'authorized'), episode.artist)).toBe('A show');
  });
});

describe('the list', () => {
  it('adds each pick once, and not the one that is on', () => {
    const r = addPicks(list(album(1)), [album(1), album(2), episode, album(2), album(3)], 'a3');
    expect(ids(r.list.items)).toEqual(['a1', 'a2', 'e1']);
    expect(ids(r.added)).toEqual(['a2', 'e1']);
  });
  it('is the same list when nothing changed', () => {
    const l = list(album(1));
    expect(addPicks(l, [album(1)], null).list).toBe(l);
    expect(without(l, 'nope')).toBe(l);
    expect(movePick(l, 'a1', 1)).toBe(l);
    expect(havePlayed(l, [])).toBe(l);
  });
  it('moves one up and down, and no further than the ends', () => {
    const l = list(album(1), album(2), album(3));
    expect(ids(movePick(l, 'a1', 1).items)).toEqual(['a2', 'a1', 'a3']);
    expect(ids(movePick(l, 'a3', -9).items)).toEqual(['a3', 'a1', 'a2']);
    expect(movePick(l, 'nope', 1)).toBe(l);
  });
  it('keeps what has played, the latest first, each once', () => {
    let l = havePlayed(EMPTY, [played(album(1)), played(album(2))]);
    l = havePlayed(l, [played(album(1))]);
    expect(ids(l.played)).toEqual(['a1', 'a2']);
    for (let i = 0; i < 20; i++) l = havePlayed(l, [played(album(i))]);
    expect(l.played).toHaveLength(PLAYED_MAX);
  });
  it('has the first one stand ready when nothing is on', () => {
    const items = [video, album(1)];
    expect(standing(items, null, false)).toEqual({ ready: video, next: [items[1]] });
    expect(standing(items, 'a9', false)).toEqual({ ready: null, next: items });
    // On its way to playing, it isn't also next.
    expect(standing(items, 'v1', false)).toEqual({ ready: null, next: [items[1]] });
    expect(standing(items, null, true)).toEqual({ ready: null, next: items });
    expect(standing([], null, false)).toEqual({ ready: null, next: [] });
  });
});

describe('the albums Apple Music is given ahead of time', () => {
  it('stops at the first pick it cannot play', () => {
    expect(albumsAhead([album(2), album(3), episode, album(4)], '1001', APPLE, 'authorized')).toEqual(['1002', '1003']);
    expect(albumsAhead([video, album(2)], '1001', APPLE, 'authorized')).toEqual([]);
  });
  it('stops at an album it already has', () => {
    expect(albumsAhead([album(2), album(1, { recId: 'again' }), album(3)], '1001', APPLE, 'authorized')).toEqual(['1002']);
    expect(albumsAhead([album(2), album(2, { recId: 'again' })], '1001', APPLE, 'authorized')).toEqual(['1002']);
  });
  it('is only so many', () => {
    expect(albumsAhead(Array.from({ length: 20 }, (_, i) => album(i + 2)), '1001', APPLE, 'authorized')).toHaveLength(AHEAD_MAX);
  });
});

describe('following Apple Music', () => {
  const on = { albumId: '1001', lastSong: 'Last Boat Out' };
  const read = (r: Partial<AppleRead> = {}): AppleRead => ({ albumId: '1001', playing: true, position: 100, duration: 200, title: 'Low Tide', ...r });
  const over = read({ title: 'Last Boat Out (Remastered)', position: 197 });
  const how = { before: ['1000'], after: ['1002'], skipped: false, slept: false };

  it('goes along with the songs, and with a pause', () => {
    expect(appleStep(on, read(), read({ position: 101 }), how)).toEqual({ do: 'nothing' });
    expect(appleStep(on, read(), read({ playing: false }), how)).toEqual({ do: 'nothing' });
    expect(appleStep(on, null, read({ playing: false, position: 0 }), how)).toEqual({ do: 'nothing' });
  });
  it('does not take the gap between two songs for the end of the album', () => {
    expect(appleStep(on, read({ position: 198 }), read({ playing: false, position: 0, title: 'Harbor Lights' }), how)).toEqual({ do: 'nothing' });
  });
  it('knows the end, whether it lets go of the album or goes back to its start', () => {
    expect(appleStep(on, over, read({ albumId: '', playing: false, position: 0, title: '' }), how)).toEqual({ do: 'ended' });
    expect(appleStep(on, over, read({ playing: false, position: 0 }), how)).toEqual({ do: 'ended' });
    // The first album it was given, when that was an earlier one.
    expect(appleStep(on, over, read({ albumId: '1000', playing: false, position: 0 }), how)).toEqual({ do: 'ended' });
  });
  it('leaves an album paused near its end alone', () => {
    expect(appleStep(on, over, { ...over, playing: false }, how)).toEqual({ do: 'nothing' });
  });
  it('takes Next on the last song for the end, and on any other for the next song', () => {
    const skipped = { ...how, skipped: true };
    const early = { ...over, position: 20 };
    expect(appleStep(on, early, read({ albumId: '', playing: false, title: '' }), skipped)).toEqual({ do: 'ended' });
    expect(appleStep(on, read(), read({ playing: false, position: 0, title: 'Harbor Lights' }), skipped)).toEqual({ do: 'nothing' });
  });
  it('knows when it has gone on to the next album, or back to the last one', () => {
    expect(appleStep(on, over, read({ albumId: '1002', position: 0 }), how)).toEqual({ do: 'moved', albumId: '1002' });
    expect(appleStep(on, read({ position: 1 }), read({ albumId: '1000', position: 0 }), how)).toEqual({ do: 'moved', albumId: '1000' });
    expect(appleStep(on, read({ position: 1 }), read({ albumId: '1000', position: 0, playing: false }), how)).toEqual({ do: 'moved', albumId: '1000' });
  });
  it('knows when it was dropped partway through', () => {
    expect(appleStep(on, read(), read({ albumId: '', playing: false }), how)).toEqual({ do: 'gone' });
    expect(appleStep(on, null, read({ albumId: '', playing: false }), { ...how, slept: true })).toEqual({ do: 'gone' });
  });
  it('works out an end that came while the phone was locked', () => {
    const slept = { ...how, slept: true };
    expect(appleStep(on, read(), read({ albumId: '', playing: false }), slept)).toEqual({ do: 'ended' });
    expect(appleStep(on, read(), read({ playing: false, position: 0 }), slept)).toEqual({ do: 'ended' });
    // Paused from the lock screen, partway through.
    expect(appleStep(on, read(), read({ playing: false, position: 140 }), slept)).toEqual({ do: 'nothing' });
  });
  it('can tell the end without knowing the songs', () => {
    expect(appleStep({ albumId: '1001' }, over, read({ albumId: '', playing: false }), how)).toEqual({ do: 'ended' });
  });

  const known = (id: string) => [album(1), album(2), album(3)].find((p) => p.recId === id);
  const start: UpNextList = { items: [album(2), album(3), episode], played: [] };
  it('moves the list along with it', () => {
    const r = followTo(start, appleAlbum(album(1), '1001'), '1002', known)!;
    expect(r.on).toMatchObject({ recId: 'a2', albumId: '1002', lastSong: 'Last 2' });
    expect(ids(r.list.items)).toEqual(['a3', 'e1']);
    expect(ids(r.list.played)).toEqual(['a1']);
  });
  it('counts one that played while the phone was locked as played', () => {
    const r = followTo(start, appleAlbum(album(1), '1001'), '1003', known)!;
    expect(ids(r.list.items)).toEqual(['e1']);
    expect(ids(r.list.played)).toEqual(['a2', 'a1']);
  });
  it('puts them back when it goes back', () => {
    const there = followTo(start, appleAlbum(album(1), '1001'), '1003', known)!;
    const back = followTo(there.list, there.on, '1001', known)!;
    expect(back.on).toMatchObject({ recId: 'a1', albumId: '1001' });
    expect(ids(back.list.items)).toEqual(['a2', 'a3', 'e1']);
    expect(back.list.played).toEqual([]);
  });
  it('does not know an album that is none of ours', () => {
    expect(followTo(start, appleAlbum(album(1), '1001'), '9999', known)).toBeNull();
  });
});

describe('the ones still wrapped', () => {
  it('names who they are from and nothing else', () => {
    expect(wrappedLine([])).toBeUndefined();
    expect(wrappedLine(['Theo'])).toBe("The one from Theo is still wrapped, so it isn't included.");
    expect(wrappedLine(['Theo', 'Theo'])).toBe("The 2 from Theo are still wrapped, so they aren't included.");
    expect(wrappedLine(['Theo', 'June'])).toBe("The ones from Theo and June are still wrapped, so they aren't included.");
    expect(wrappedLine(['Theo', 'June', 'Maya'])).toBe("3 are still wrapped, so they aren't included.");
  });
});
