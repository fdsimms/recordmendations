import { describe, expect, it } from 'vitest';
import { pickNextRec, positionBetween, type PendingRec } from '../../shared/rotation.ts';

const rec = (recId: string, senderId: string, position: number, createdAt = '2026-11-01T00:00:00Z'): PendingRec => ({ recId, senderId, position, createdAt });

describe('pickNextRec', () => {
  it('takes the top of the only sender’s queue', () => {
    expect(pickNextRec([rec('b', 'frankie', 2), rec('a', 'frankie', 1)], new Map(), ['frankie', 'brittany'])?.recId).toBe('a');
  });

  it('gives nothing when nothing is lined up', () => {
    expect(pickNextRec([], new Map(), [])).toBeNull();
  });

  it('lets the sender whose album came least recently go next', () => {
    const last = new Map([
      ['ana', '2026-11-30T12:00:00Z'],
      ['ben', '2026-11-29T12:00:00Z'],
    ]);
    expect(pickNextRec([rec('a1', 'ana', 1), rec('b1', 'ben', 1)], last, ['ana', 'ben'])?.recId).toBe('b1');
  });

  it('puts someone who has never sent one first, then breaks ties by join order', () => {
    const last = new Map([['ana', '2026-11-30T12:00:00Z']]);
    const pending = [rec('a1', 'ana', 1), rec('c1', 'cy', 1), rec('b1', 'ben', 1)];
    expect(pickNextRec(pending, last, ['ana', 'ben', 'cy'])?.recId).toBe('b1');
  });

  it('breaks a position tie by when it was queued', () => {
    const pending = [rec('late', 'ana', 1, '2026-11-02T00:00:00Z'), rec('early', 'ana', 1, '2026-11-01T00:00:00Z')];
    expect(pickNextRec(pending, new Map(), ['ana'])?.recId).toBe('early');
  });
});

describe('positionBetween', () => {
  it('fits between neighbors or past either end', () => {
    expect(positionBetween(1, 2)).toBe(1.5);
    expect(positionBetween(null, 1)).toBe(0);
    expect(positionBetween(3, null)).toBe(4);
    expect(positionBetween(null, null)).toBe(1);
  });
});
