import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

/** Ana and Ben, before the drop hour unless a test moves the clock. */
async function pair(extra: string[] = []) {
  const t = setup();
  const a = await t.person('Ana');
  const b = await t.person('Ben');
  const rest = [];
  for (const name of extra) rest.push(await t.person(name));
  const g = await t.group('Us', [a, b, ...rest]);
  t.clock.set('2026-12-02T13:00:00Z');
  const line = async (appleId: string, more: Record<string, unknown> = {}) =>
    (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album(appleId), toUserId: b.id, ...more })).body;
  return { t, a, b, g, line };
}

describe('what a queued pick says about when it goes out', () => {
  it('names the day when nothing is ahead of it, and the pick ahead when something is', async () => {
    const { t, b, line } = await pair();
    expect((await line('1000')).deliveredNow).toBe(true);
    await t.listen(b);
    expect((await line('1001')).queuedNote).toBe('Ben gets it tomorrow.');
    expect((await line('1002')).queuedNote).toBe('Ben gets it after Blue.');
  });

  it("doesn't promise a day when others send to the same person", async () => {
    const { line } = await pair(['Cal']);
    await line('1000');
    expect((await line('1001')).queuedNote).toBe("It's the next one Ben gets from you.");
  });

  it('says it is next in the queue for a pick to everyone', async () => {
    const { line } = await pair(['Cal']);
    await line('1000', { toUserId: null });
    expect((await line('1001', { toUserId: null })).queuedNote).toBe("It's next in your queue.");
    expect((await line('1002', { toUserId: null })).queuedNote).toBe('It goes out after Blue.');
  });
});
