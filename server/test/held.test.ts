import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

async function pair() {
  const t = setup();
  const [a, b] = [await t.person('Ana'), await t.person('Ben')];
  const g = await t.group('Us', [a, b]);
  const send = async (id: string) => (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album(id) })).body;
  const today = async () => (await t.call('GET', '/today', b.session)).body;
  const got = () => (t.db.prepare('SELECT COUNT(*) AS n FROM deliveries WHERE user_id = ?').get(b.id) as { n: number }).n;
  return { t, a, b, g, send, today, got };
}

describe('a pick nobody has listened to', () => {
  it('stays on Today and holds the next one back until the day after they listen', async () => {
    const { t, b, send, today, got } = await pair();
    await send('1000');
    const second = await send('1001');
    expect(second.queuedNote).toBe('Ben gets it after they listen to the last one.');

    t.clock.set('2026-12-04T13:00:00Z');
    let view = await today();
    expect(view.groups[0].today.album.title).toBe('In Rainbows');
    expect(view.groups[0].today.dayKey).toBe('2026-12-01');
    expect(view.backlog).toEqual([]);
    expect(got()).toBe(1);

    // Listened: it keeps its place for the rest of the day, and nothing else arrives yet.
    await t.call('PATCH', `/deliveries/${view.groups[0].today.id}`, b.session, { listened: true });
    view = await today();
    expect(view.groups[0].today.album.title).toBe('In Rainbows');
    expect(got()).toBe(1);

    t.clock.set('2026-12-05T13:00:00Z');
    expect((await today()).groups[0].today.album.title).toBe('Blue');
  });

  it('is marked listened by playing it', async () => {
    const { t, a, b, send, today } = await pair();
    const rec = await send('1000');
    // The sender playing their own pick marks nothing.
    expect((await t.call('POST', `/recs/${rec.id}/played`, a.session)).body).toEqual({ marked: false });
    expect((await t.call('POST', `/recs/${rec.id}/played`, b.session)).body).toEqual({ marked: true });
    expect((await today()).groups[0].today.mine.listenedAt).not.toBeNull();
  });

  it('stacks up instead where everyone gets the same pick', async () => {
    const { t, a, g, send, today, got } = await pair();
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { mode: 'club' });
    await send('1000');
    await send('1001');
    await today();
    t.clock.set('2026-12-02T13:00:00Z');
    const view = await today();
    expect(got()).toBe(2);
    expect(view.groups[0].today.album.title).toBe('Blue');
    expect(view.groups[0].earlier.map((d: any) => d.album.title)).toEqual(['In Rainbows']);
  });
});
