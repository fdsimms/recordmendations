import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

/** Ana's queue for Ben is full, In Rainbows then Blue, and it is before his drop hour. */
async function fullQueue() {
  const t = setup();
  const a = await t.person('Ana');
  const b = await t.person('Ben');
  const g = await t.group('Us', [a, b]);
  t.clock.set('2026-12-01T03:00:00Z');
  const line = async (appleId: string, more: Record<string, unknown> = {}) =>
    (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album(appleId), toUserId: b.id, ...more }));
  const first = (await line('1000', { note: 'For your walk' })).body.id as string;
  const second = (await line('1001')).body.id as string;
  const queue = async () => (await t.call('GET', '/queue', a.session)).body.map((q: any) => q.album.title);
  return { t, a, b, g, line, first, second, queue };
}

describe('replacing a pick when the queue is full', () => {
  it("takes the old pick's place in the queue, and the old one never goes out", async () => {
    const { t, a, b, line, first, queue } = await fullQueue();
    const r = await line('1002', { replaces: first, note: 'This one instead' });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ replaced: true, deliveredNow: false });
    expect(await queue()).toEqual(['Kind of Blue', 'Blue']);
    expect((await t.call('GET', `/recs/${first}`, a.session)).status).toBe(404);
    t.clock.set('2026-12-01T13:00:00Z');
    const today = (await t.call('GET', '/today', b.session)).body.groups[0];
    expect(today.today.album.title).toBe('Kind of Blue');
    expect(today.today.note).toBe('This one instead');
    expect(today.waiting[0].count).toBe(1);
  });

  it('keeps the old pick when the new one is refused', async () => {
    const { line, first, second, queue } = await fullQueue();
    expect((await line('1002', { replaces: first, note: 'x'.repeat(281) })).status).toBe(400);
    // Already lined up as the other one.
    expect((await line('1001', { replaces: first })).status).toBe(409);
    expect(await queue()).toEqual(['In Rainbows', 'Blue']);
    // The same album again, to say something else about it, is fine: only one is left.
    expect((await line('1001', { replaces: second, note: 'Said better' })).status).toBe(200);
    expect(await queue()).toEqual(['In Rainbows', 'Blue']);
  });

  it('adds the new pick and leaves the old one alone when that one went out in the meantime', async () => {
    const { t, b, line, first, queue } = await fullQueue();
    t.clock.set('2026-12-01T13:00:00Z');
    await t.call('GET', '/today', b.session);
    const r = await line('1002', { replaces: first });
    expect(r.body).toMatchObject({ replaced: false });
    expect(await queue()).toEqual(['Blue', 'Kind of Blue']);
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today.album.title).toBe('In Rainbows');
    // Full again, and the one named is gone: refused, not quietly put in place of another.
    expect((await line('1003', { replaces: first })).status).toBe(409);
    expect(await queue()).toEqual(['Blue', 'Kind of Blue']);
  });

  it("can't touch someone else's pick, or one in another club", async () => {
    const { t, a, b, g, line, second, queue } = await fullQueue();
    const theirs = (await t.call('POST', '/recs', b.session, { groupId: g, albumId: await t.album('1003'), toUserId: a.id })).body.id;
    expect((await line('1002', { replaces: theirs })).status).toBe(409);
    expect((await t.call('GET', '/queue', b.session)).body).toHaveLength(1);
    const other = await t.group('Work', [a, b]);
    const r = await t.call('POST', '/recs', a.session, { groupId: other, albumId: await t.album('1002'), toUserId: b.id, replaces: second });
    expect(r.body.replaced).toBe(false);
    expect((await queue()).sort()).toEqual(['Blue', 'In Rainbows', 'Kind of Blue']);
  });

  it('works on a turn waiting in a club where everyone gets the same pick', async () => {
    const { t, a, g, line, second, queue } = await fullQueue();
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { mode: 'club' });
    expect((await line('1002')).body.error).toBe('You already have 2 lined up for Us. Replace one of them, or wait until one goes out.');
    expect((await line('1002', { replaces: second })).body.replaced).toBe(true);
    expect(await queue()).toEqual(['In Rainbows', 'Kind of Blue']);
  });
});
