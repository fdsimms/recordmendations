import { describe, expect, it } from 'vitest';
import { HERO_MAX, HERO_MIN, heroCoverSize } from '../../shared/hero.ts';

describe('heroCoverSize', () => {
  it('takes what is left of the window on a regular phone', () => {
    expect(heroCoverSize(852)).toBe(212);
  });
  it('shrinks on a small phone but never below the minimum', () => {
    expect(heroCoverSize(667)).toBe(HERO_MIN);
    expect(heroCoverSize(0)).toBe(HERO_MIN);
  });
  it('stops growing on a tall window', () => {
    expect(heroCoverSize(932)).toBe(HERO_MAX);
    expect(heroCoverSize(2000)).toBe(HERO_MAX);
  });
});
