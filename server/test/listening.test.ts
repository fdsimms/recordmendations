import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

async function pair() {
  const t = setup();
  const a = await t.person('Ana');
  const b = await t.person('Ben', { wrapPicks: false });
  const g = await t.group('Us', [a, b]);
  const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id })).body.id;
  const delivery = (await t.call('GET', '/today', b.session)).body.groups[0].today;
  return { t, a, b, g, rec, delivery };
}

describe('listening and reviewing', () => {
  it('saves a rating, note and favorite tracks, and counts it as listened', async () => {
    const { t, b, delivery } = await pair();
    const res = await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { rating: 4, note: 'So good', favoriteTracks: ['1-2'], submit: true });
    expect(res.body.mine).toMatchObject({ rating: 4, note: 'So good', favoriteTracks: ['1-2'] });
    expect(res.body.mine.listenedAt).not.toBeNull();
    expect((await t.call('GET', '/today', b.session)).body.streak).toBe(1);
  });

  it('tells the sender about the first review only', async () => {
    const { t, b, delivery } = await pair();
    await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { rating: 5, submit: true });
    await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { note: 'Changed my mind, still 5', submit: true });
    const toAna = t.pusher.sent.filter((p) => p.to.includes('Ana'));
    expect(toAna).toHaveLength(1);
    expect(toAna[0].title).toBe('Ben reviewed In Rainbows ★★★★★');
  });

  it('keeps a rating and note as a draft only the writer sees until they submit', async () => {
    const { t, a, b, rec, delivery } = await pair();
    const saved = await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { rating: 4, note: 'Still thinking' });
    expect(saved.body.mine).toMatchObject({ rating: 4, note: 'Still thinking', reviewedAt: null });
    expect(saved.body.unsent).toBe(true);
    // The sender sees nothing of it, and isn't told.
    const asSender = (await t.call('GET', `/recs/${rec}`, a.session)).body;
    expect(JSON.stringify(asSender)).not.toContain('Still thinking');
    expect(asSender.reviews.filter((r: { rating: number | null }) => r.rating)).toEqual([]);
    expect(t.pusher.sent.filter((p) => p.to.includes('Ana'))).toHaveLength(0);
    // The writer still sees their own draft on the album's page.
    expect((await t.call('GET', `/recs/${rec}`, b.session)).body.myDelivery.mine.note).toBe('Still thinking');

    const sent = await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { submit: true });
    expect(sent.body.unsent).toBe(false);
    expect(sent.body.mine.reviewedAt).not.toBeNull();
    expect(JSON.stringify((await t.call('GET', `/recs/${rec}`, a.session)).body)).toContain('Still thinking');
    expect(t.pusher.sent.filter((p) => p.to.includes('Ana'))).toHaveLength(1);

    // An edit after that is a draft again: the sender keeps seeing what was submitted.
    await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { note: 'Second thoughts' });
    expect(JSON.stringify((await t.call('GET', `/recs/${rec}`, a.session)).body)).not.toContain('Second thoughts');
    await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { submit: true });
    expect(JSON.stringify((await t.call('GET', `/recs/${rec}`, a.session)).body)).toContain('Second thoughts');
    expect(t.pusher.sent.filter((p) => p.to.includes('Ana'))).toHaveLength(1);
  });

  it('refuses to submit an empty review', async () => {
    const { t, b, delivery } = await pair();
    const res = await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { submit: true });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Add a rating or a note before you submit.');
  });

  it('refuses a rating out of range and someone else’s delivery', async () => {
    const { t, a, b, delivery } = await pair();
    expect((await t.call('PATCH', `/deliveries/${delivery.id}`, b.session, { rating: 6, submit: true })).status).toBe(400);
    expect((await t.call('PATCH', `/deliveries/${delivery.id}`, a.session, { rating: 3, submit: true })).status).toBe(404);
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
