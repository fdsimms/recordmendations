import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

async function pair() {
  const t = setup();
  const a = await t.person('Ana');
  const b = await t.person('Ben');
  const g = await t.group('Us', [a, b]);
  const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id })).body.id;
  const delivery = (await t.call('GET', '/today', b.session)).body.groups[0].today;
  return { t, a, b, g, rec, delivery };
}

describe('listening and reviewing', () => {
  it('saves a rating, note and favorite tracks, and counts it as listened', async () => {
    const { t, b, delivery } = await pair();
    const res = await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { rating: 4, note: 'So good', favoriteTracks: ['1-2'] });
    expect(res.body.mine).toMatchObject({ rating: 4, note: 'So good', favoriteTracks: ['1-2'] });
    expect(res.body.mine.listenedAt).not.toBeNull();
    expect((await t.call('GET', '/today', b.session)).body.streak).toBe(1);
  });

  it('tells the sender about the first review only', async () => {
    const { t, b, delivery } = await pair();
    await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { rating: 5 });
    await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { note: 'Changed my mind, still 5' });
    const toAna = t.pusher.sent.filter((p) => p.to.includes('Ana'));
    expect(toAna).toHaveLength(1);
    expect(toAna[0].title).toBe('Ben reviewed In Rainbows ★★★★★');
  });

  it('refuses a rating out of range and someone else’s delivery', async () => {
    const { t, a, b, delivery } = await pair();
    expect((await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { rating: 6 })).status).toBe(400);
    expect((await t.call('PATCH', `/deliveries/${delivery.id}`, a.session, { rating: 3 })).status).toBe(404);
  });

  it('runs a conversation between sender and recipient, with unread counts', async () => {
    const { t, a, b, rec } = await pair();
    await t.call('POST', `/recs/${rec}/comments`, a.session, { body: 'Did you get to track 7?' });
    let today = (await t.call('GET', '/today', b.session)).body;
    expect(today.groups[0].today.unreadComments).toBe(1);
    expect(today.activity[0]).toMatchObject({ kind: 'comment', text: 'Did you get to track 7?' });
    await t.call('POST', `/recs/${rec}/read`, b.session);
    await t.call('POST', '/activity/seen', b.session);
    today = (await t.call('GET', '/today', b.session)).body;
    expect(today.groups[0].today.unreadComments).toBe(0);
    expect(today.activity).toEqual([]);
    expect(t.pusher.sent.some((p) => p.to.includes('Ben') && p.title === 'Ana on In Rainbows')).toBe(true);
  });

  it('shows history both ways', async () => {
    const { t, a, b } = await pair();
    expect((await t.call('GET', '/history', a.session)).body.map((h: any) => h.direction)).toEqual(['sent']);
    expect((await t.call('GET', '/history', b.session)).body.map((h: any) => h.direction)).toEqual(['received']);
  });
});
