import { describe, expect, it } from 'vitest';
import { heroCoverHeight, titleMarkSize } from '../../shared/hero.ts';

describe('heroCoverHeight', () => {
  it('is square on a tall phone', () => {
    expect(heroCoverHeight(440, 956)).toBe(440);
  });
  it('gives up a little height so the play button shows on a regular one', () => {
    expect(heroCoverHeight(393, 852)).toBe(372);
  });
  it('never crops more than a fifth, however short the window', () => {
    expect(heroCoverHeight(375, 667)).toBe(300);
    expect(heroCoverHeight(375, 0)).toBe(300);
  });
});

describe('titleMarkSize', () => {
  const WIDTH = 340;
  it('gives a short title the biggest marks', () => {
    expect(titleMarkSize('Blue', WIDTH)).toBe(68);
    expect(titleMarkSize('Rumours', WIDTH)).toBe(68);
  });
  it('gets smaller as titles get longer', () => {
    const sizes = ['Rumours', 'Remain in Light', 'Songs in the Key of Life', 'The Rise and Fall of Ziggy Stardust and the Spiders from Mars', 'An episode title that goes on for much longer than any album title would, and then keeps going until it is a whole paragraph'].map((t) => titleMarkSize(t, WIDTH));
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(new Set(sizes).size).toBeGreaterThan(3);
  });
  it('never breaks a long word', () => {
    expect(titleMarkSize('Supermodified', WIDTH)).toBeLessThan(68);
    expect(titleMarkSize('GEOGADDIBOOGALOO', WIDTH)).toBeLessThan(48);
  });
  it('fits a narrower phone', () => {
    expect(titleMarkSize('Titanic Rising', 270)).toBeLessThanOrEqual(titleMarkSize('Titanic Rising', WIDTH));
  });
});
