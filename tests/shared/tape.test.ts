import { describe, expect, it } from 'vitest';
import { caughtUp, commentAt, counterAt, FULL, HUB, onLine, owedSeek, placeIn, ranOut, reelsAt, secondsTurned, turnBetween, windSpeed } from '../../shared/tape.ts';

describe('turning', () => {
  it('goes a minute a turn, either way', () => {
    expect(secondsTurned(2 * Math.PI)).toBeCloseTo(60);
    expect(secondsTurned(-Math.PI)).toBeCloseTo(-30);
  });
  it('takes the short way round, across the top too', () => {
    expect(turnBetween(3, -3)).toBeCloseTo(2 * Math.PI - 6);
    expect(turnBetween(-3, 3)).toBeCloseTo(6 - 2 * Math.PI);
    expect(turnBetween(0.2, 0.5)).toBeCloseTo(0.3);
  });
  it('adds up to whole turns', () => {
    let sum = 0;
    let was = 0;
    for (let i = 1; i <= 80; i++) {
      const at = Math.atan2(Math.sin(i / 4), Math.cos(i / 4));
      sum += turnBetween(was, at);
      was = at;
    }
    expect(sum).toBeCloseTo(20);
  });
  it('stays inside the episode, once its length is known', () => {
    expect(placeIn(-4, 100)).toBe(0);
    expect(placeIn(500, 100)).toBe(99);
    expect(placeIn(500, 0)).toBe(500);
  });
});

describe('a player that has just loaded', () => {
  it('is sent where it was asked to go before it could hear', () => {
    expect(owedSeek(300, 0)).toBe(300);
    expect(owedSeek(0, 300)).toBe(0);
  });
  it('is left alone when nothing was asked, or it is there', () => {
    expect(owedSeek(null, 40)).toBeNull();
    expect(owedSeek(41, 40)).toBeNull();
  });
});

describe('winding', () => {
  it('starts slowly and gets faster, up to a limit', () => {
    expect(windSpeed(0, 1800)).toBe(12);
    expect(windSpeed(1, 1800)).toBe(72);
    expect(windSpeed(9, 1800)).toBe(90);
  });
  it('crosses a three hour episode in about half a minute', () => {
    expect(windSpeed(60, 3 * 3600)).toBeGreaterThan((3 * 3600) / 30);
  });
});

describe('catching up with the player', () => {
  it('waits while the player still says where it was', () => {
    expect(caughtUp(300, { t: 12, playing: true }, 0.4)).toBe(false);
    expect(caughtUp(300, { t: 301, playing: true }, 0.4)).toBe(true);
  });
  it('gives up only on a player that is playing somewhere else', () => {
    expect(caughtUp(300, { t: 12, playing: true }, 7)).toBe(true);
    expect(caughtUp(300, { t: 0, playing: false }, 60)).toBe(false);
  });
  it('tells the end from a stop partway', () => {
    expect(ranOut(1798, 1800)).toBe(true);
    expect(ranOut(900, 1800)).toBe(false);
    expect(ranOut(0, 0)).toBe(false);
  });
});

describe('the tape', () => {
  it('goes from the left reel to the right one, and never loses any', () => {
    expect(reelsAt(0, 100)).toEqual([FULL, HUB]);
    expect(reelsAt(100, 100)).toEqual([HUB, FULL]);
    for (const t of [10, 37, 50, 88]) {
      const [l, r] = reelsAt(t, 100);
      expect(l ** 2 + r ** 2).toBeCloseTo(FULL ** 2 + HUB ** 2);
    }
    expect(reelsAt(50, 0)).toEqual([FULL, HUB]);
  });
  it('counts minutes, then hours', () => {
    expect(counterAt(0)).toBe('00:00');
    expect(counterAt(249.9)).toBe('04:09');
    expect(counterAt(3725)).toBe('1:02:05');
  });
});

describe('pinned comments', () => {
  const c = (id: string, at: number | null) => ({ id, moment: at === null ? null : { at } });
  const all = [c('late', 60), c('plain', null), c('early', 50), c('same', 60)];
  it('come up when the tape reaches them, and go again', () => {
    expect(commentAt(all, 49)).toBeNull();
    expect(commentAt(all, 50)?.id).toBe('early');
    expect(commentAt(all, 60)?.id).toBe('same');
    expect(commentAt(all, 73.9)?.id).toBe('same');
    expect(commentAt(all, 74)).toBeNull();
  });
  it('catch a finger on the line that comes near their flag', () => {
    expect(onLine(150, 300, 600, [310])).toBe(310);
    expect(onLine(100, 300, 600, [310])).toBe(200);
    expect(onLine(152, 300, 600, [290, 306])).toBe(306);
    expect(onLine(900, 300, 600, [])).toBe(599);
  });
});
