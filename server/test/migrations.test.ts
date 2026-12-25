import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS } from '../src/db.ts';

/** One short hash per entry of MIGRATIONS, of its SQL with whitespace collapsed. */
function fingerprints(): string[] {
  return MIGRATIONS.map((sql) => createHash('sha256').update(sql.replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12));
}

// Every migration that has shipped, in order. A deployed database only remembers how many it has
// run, so a shipped entry that changes or moves is skipped or run twice there. When you add a
// migration at the end of MIGRATIONS, append the hash this test prints for it, at the end.
const SHIPPED = [
  '588f5be841b8', // 0
  'd1f05a9db1f7', // 1
  'c95bca7ea04c', // 2
  '409019586fb7', // 3
  '1ccebff97014', // 4
  '00a2512a385d', // 5
  'a3bb555a533d', // 6
  'be95cbeeb13c', // 7
  '8a78aabf4ba7', // 8
  'f2e9d65e81e8', // 9
  'b1e32e92cc24', // 10
  '1a466547a6e6', // 11
  '86aed7f0b42d', // 12
  'da726d596495', // 13
  '8456c2910744', // 14
  'caebdc0e6c9d', // 15
  '8c23a4af3f36', // 16
  'bdc131b02276', // 17
  'fdee26c2ee88', // 18
  '4fb9b9dcf7df', // 19
  '9107ee2eca88', // 20
  '68ee3791d473', // 21
  'cc2fdff02ae0', // 22
  'a260f225a75b', // 23
  '27de6ff51212', // 24
];

describe('MIGRATIONS', () => {
  it('still starts with every shipped migration, unchanged and in order', () => {
    const now = fingerprints();
    expect(now.length, 'A shipped migration was removed from MIGRATIONS. They are never removed.').toBeGreaterThanOrEqual(SHIPPED.length);
    SHIPPED.forEach((hash, i) => {
      expect(now[i], `MIGRATIONS[${i}] is not the migration that shipped there: it was edited, or a new one was put before it. Put the original back and add any change as a new entry at the end.`).toBe(hash);
    });
    const added = now.slice(SHIPPED.length);
    expect(added, `MIGRATIONS has ${added.length} new entr${added.length === 1 ? 'y' : 'ies'} at the end (index ${SHIPPED.length} on). Check that's where it belongs, then append to SHIPPED in server/test/migrations.test.ts: ${added.map((h) => `'${h}',`).join(' ')}`).toEqual([]);
  });
});
