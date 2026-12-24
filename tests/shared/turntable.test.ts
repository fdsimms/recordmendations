import { describe, expect, it } from 'vitest';
import { aimAt, angleOf, angleToward, CENTER, FIRST, grooveOf, INNER, LAST, needleAt, nextSide, nextStep, oneSide, OUTER, sideName, sidesOf, songAt, spotOf, type Side } from '../../shared/turntable.ts';

const tracks = (...minutes: (number | null)[]) => minutes.map((m) => ({ disc: 1, ms: m === null ? null : m * 60_000 }));
const album = sidesOf(tracks(3, 4, 5, 3, 4, 5));

describe('sidesOf', () => {
  it('cuts a record between the songs nearest its middle, and starts each side at zero', () => {
    expect(album.map((s) => s.songs.map((x) => x.index))).toEqual([[0, 1, 2], [3, 4, 5]]);
    expect(album[0].songs.map((x) => x.at)).toEqual([0, 180, 420]);
    expect(album[1].songs.map((x) => x.at)).toEqual([0, 180, 420]);
    expect(album.map((s) => s.length)).toEqual([720, 720]);
  });
  it('gives both sides something, even when one song is most of the record', () => {
    expect(sidesOf(tracks(1, 40)).map((s) => s.songs.length)).toEqual([1, 1]);
    expect(sidesOf(tracks(40, 1, 1)).map((s) => s.songs.length)).toEqual([1, 2]);
  });
  it('has one side for one song', () => {
    expect(sidesOf(tracks(40))).toHaveLength(1);
  });
  it('makes each disc a record of its own', () => {
    const box = sidesOf([1, 1, 2, 2, 3].map((disc) => ({ disc, ms: 200_000 })));
    expect(box.map((s) => s.disc)).toEqual([1, 1, 2, 2, 3]);
    expect(box.map((s) => s.songs.map((x) => x.index))).toEqual([[0], [1], [2], [3], [4]]);
  });
  it('takes a song with no length to be as long as the others', () => {
    expect(sidesOf(tracks(2, null, 4))[0].songs[0].length).toBe(120);
    expect(sidesOf(tracks(2, null, 4)).flatMap((s) => s.songs)[1].length).toBe(180);
    expect(sidesOf(tracks(null, null)).every((s) => s.length > 0)).toBe(true);
  });
  it('names the sides', () => {
    expect([0, 1, 3].map(sideName)).toEqual(['A', 'B', 'D']);
    expect(nextSide(album, 0)).toBe(1);
    expect(nextSide(album, 1)).toBe(0);
  });
});

describe('places on the record', () => {
  it('finds a song by where the needle is, and where the needle goes for a song', () => {
    expect(songAt(album[0], 0).index).toBe(0);
    expect(songAt(album[0], 179.9).index).toBe(0);
    expect(songAt(album[0], 180).index).toBe(1);
    expect(spotOf(album, 4, 30)).toEqual({ side: 1, t: 210 });
    expect(spotOf(album, 9, 0)).toBeNull();
  });
  it('keeps a song that runs long inside its own part of the side', () => {
    const spot = spotOf(album, 0, 200)!;
    expect(songAt(album[spot.side], spot.t).index).toBe(0);
  });
  it('puts the needle on its groove', () => {
    for (const t of [0, 100, 400, 720]) {
      const n = needleAt(angleOf(album[0], t));
      expect(Math.hypot(n.x - CENTER.x, n.y - CENTER.y)).toBeCloseTo(grooveOf(album[0], t), 6);
      expect(angleToward(n)).toBeCloseTo(angleOf(album[0], t), 6);
    }
    expect(grooveOf(album[0], 0)).toBe(OUTER);
    expect(grooveOf(album[0], 720)).toBe(INNER);
    expect(FIRST).toBeGreaterThan(0);
    expect(LAST).toBeGreaterThan(FIRST);
  });
});

describe('aimAt', () => {
  const side = album[0];
  const near = (t: number, off: number) => aimAt(side, angleOf(side, t + off));

  it('catches on the start of a song from either side of it', () => {
    for (const off of [-25, 0, 25]) expect(near(180, off)).toMatchObject({ t: 180, caught: 1 });
    expect(near(180, 25).angle).toBeCloseTo(angleOf(side, 180), 6);
  });
  it('starts partway through a song away from its start', () => {
    const aim = near(180, 100);
    expect(aim.caught).toBeNull();
    expect(aim.t).toBeCloseTo(280, 3);
  });
  it('leaves a short song a middle to land in', () => {
    const short: Side = sidesOf([...tracks(20), { disc: 1, ms: 30_000 }, ...tracks(20), ...tracks(41)])[0];
    const song = short.songs[1];
    expect(aimAt(short, angleOf(short, song.at + song.length / 2))).toMatchObject({ caught: null });
  });
  it('goes over every song once, in order, as the arm is dragged across', () => {
    const caught: number[] = [];
    for (let a = 0; a <= LAST; a += 0.001) {
      const c = aimAt(side, a).caught;
      if (c !== null && caught.at(-1) !== c) caught.push(c);
    }
    expect(caught).toEqual([0, 1, 2]);
  });
  it('is off the record short of it, and never past the last groove', () => {
    expect(aimAt(side, FIRST * 0.5)).toMatchObject({ t: null, caught: null });
    expect(aimAt(side, FIRST * 0.9)).toMatchObject({ t: 0, caught: 0 });
    const end = aimAt(side, 3);
    expect(end.angle).toBe(LAST);
    expect(end.t).toBe(715);
  });
  it('lets an episode start a few minutes in', () => {
    const [talk] = oneSide(3600);
    expect(aimAt(talk, angleOf(talk, 150)).t).toBeCloseTo(150, 3);
    expect(aimAt(talk, angleOf(talk, 20)).t).toBe(0);
  });
});

describe('nextStep', () => {
  const on = (side: number, t: number) => ({ side, t, on: true });
  const playing = (side: number, t: number) => ({ spot: { side, t }, playing: true });
  const paused = (side: number, t: number) => ({ spot: { side, t }, playing: false });

  it('creeps along with the music', () => {
    expect(nextStep(on(0, 10), playing(0, 11), album)).toEqual({ do: 'follow', spot: { side: 0, t: 11 } });
  });
  it('carries the needle to where the music has jumped, or where it has started', () => {
    expect(nextStep(on(0, 10), playing(0, 180), album).do).toBe('swing');
    expect(nextStep({ side: 0, t: 0, on: false }, playing(0, 0), album).do).toBe('swing');
  });
  it('turns the record over when the music goes on to the next side', () => {
    expect(nextStep(on(0, 719), playing(1, 0), album)).toEqual({ do: 'turn', spot: { side: 1, t: 0 } });
  });
  it('lifts the needle when it is paused, even near the end', () => {
    expect(nextStep(on(0, 100), paused(0, 100), album).do).toBe('lift');
    expect(nextStep(on(1, 717), paused(1, 717), album).do).toBe('lift');
    expect(nextStep(on(0, 718), null, album).do).toBe('home');
  });
  it('knows the end of the album from the player letting go of it, or going back to its start', () => {
    expect(nextStep(on(1, 718), null, album).do).toBe('end');
    expect(nextStep(on(1, 718), paused(0, 0), album).do).toBe('end');
    expect(nextStep(on(1, 718), paused(1, 420), album).do).toBe('end');
  });
  it('goes back to its rest when something else is on', () => {
    expect(nextStep(on(0, 100), null, album).do).toBe('home');
  });
  it('stays put while nothing moves, and when the song is not one the album lists', () => {
    expect(nextStep({ side: 0, t: 0, on: false }, null, album).do).toBe('nothing');
    expect(nextStep({ side: 0, t: 30, on: false }, paused(0, 30), album).do).toBe('nothing');
    expect(nextStep({ side: 0, t: 30, on: false }, paused(0, 90), album).do).toBe('follow');
    expect(nextStep(on(0, 30), { spot: null, playing: true }, album)).toEqual({ do: 'follow', spot: { side: 0, t: 30 } });
  });
});
