import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

describe('what each person can see', () => {
  it('keeps a queued album a surprise until it arrives', async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    const g = await t.group('Us', [a, b]);
    t.clock.set('2026-12-01T03:00:00Z');
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id })).body.id;
    expect((await t.call('GET', `/recs/${rec}`, b.session)).status).toBe(404);
    expect((await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'hi' })).status).toBe(404);
    const today = (await t.call('GET', '/today', b.session)).body;
    expect(JSON.stringify(today)).not.toContain('In Rainbows');
    expect(today.groups[0].waiting[0].count).toBe(1);
    const sender = (await t.call('GET', `/recs/${rec}`, a.session)).body;
    expect(sender.waitingFor.map((p: any) => p.name)).toEqual(['Ben']);
  });

  it("keeps an episode's transcript to the people who can see the pick", async () => {
    const t = setup();
    t.clock.set('2026-12-01T03:00:00Z');
    const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Us', [a, b]);
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { shares: ['albums', 'episodes'] });
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.episode('5000'), toUserId: b.id })).body.id;
    for (const who of [b, c]) expect((await t.call('GET', `/recs/${rec}/transcript`, who.session)).status).toBe(404);
    expect((await t.call('GET', `/recs/${rec}/transcript`, a.session)).status).toBe(200);
  });

  it('keeps a group conversation from members it hasn’t reached yet', async () => {
    const t = setup();
    const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Friends', [a, b, c]);
    await t.call('POST', '/recs', b.session, { groupId: g, albumId: await t.album('1001'), toUserId: c.id });
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'Track 3!' });
    expect((await t.call('GET', `/recs/${rec}`, c.session)).status).toBe(404);
    const activity = (await t.call('GET', '/today', c.session)).body.activity;
    expect(activity).toEqual([]);
  });

  it('only lets members into a group, and only its maker remove others', async () => {
    const t = setup();
    const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Us', [a, b]);
    expect((await t.call('POST', '/recs', c.session, { groupId: g, albumId: await t.album('1000') })).status).toBe(404);
    expect((await t.call('DELETE', `/groups/${g}/members/${a.id}`, b.session)).status).toBe(403);
    expect((await t.call('DELETE', `/groups/${g}/members/${b.id}`, b.session)).status).toBe(200);
    expect((await t.call('GET', '/groups', b.session)).body).toEqual([]);
  });

  it("keeps an album club's ratings hidden from someone until they've rated it too", async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Work', [ana, ben, cy]);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
    const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const delivery = async (p: { session: string }) => (await t.call('GET', '/today', p.session)).body.groups[0].today;
    const benDelivery = await delivery(ben);
    await delivery(cy);
    await t.call('PATCH', `/deliveries/${benDelivery.id}`, ben.session, { rating: 5, note: 'Loved it', submit: true });

    // Cy hasn't rated: Ben's review is counted, not shown, on the page or in the activity feed.
    let cyView = (await t.call('GET', `/recs/${rec}`, cy.session)).body;
    expect(cyView.reviews.map((r: { name: string }) => r.name)).toEqual(['Cy']);
    expect(cyView.hiddenReviews).toBe(1);
    expect(JSON.stringify(cyView)).not.toContain('Loved it');
    expect((await t.call('GET', '/today', cy.session)).body.activity).toEqual([]);

    // A note alone doesn't open them: it's the rating.
    const cyDelivery = await delivery(cy);
    await t.call('PATCH', `/deliveries/${cyDelivery.id}`, cy.session, { note: 'Thinking about it', submit: true });
    expect((await t.call('GET', `/recs/${rec}`, cy.session)).body.hiddenReviews).toBe(1);

    await t.call('PATCH', `/deliveries/${cyDelivery.id}`, cy.session, { rating: 3, submit: true });
    cyView = (await t.call('GET', `/recs/${rec}`, cy.session)).body;
    expect(cyView.reviews.map((r: { name: string }) => r.name).sort()).toEqual(['Ben', 'Cy']);
    expect(cyView.hiddenReviews).toBe(0);
    expect((await t.call('GET', '/today', cy.session)).body.activity.map((a: { who: { name: string } }) => a.who.name)).toEqual(['Ben']);

    // Whoever picked it sees every review as it comes in.
    const anaView = (await t.call('GET', `/recs/${rec}`, ana.session)).body;
    expect(anaView.reviews.filter((r: { rating: number | null }) => r.rating).length).toBe(2);
    expect(anaView.hiddenReviews).toBe(0);
  });

  it('shows everyone their reviews right away outside a club', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Friends', [ana, ben, cy]);
    const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const benDelivery = (await t.call('GET', '/today', ben.session)).body.groups[0].today;
    await t.call('PATCH', `/deliveries/${benDelivery.id}`, ben.session, { rating: 5, submit: true });
    const cyView = (await t.call('GET', `/recs/${rec}`, cy.session)).body;
    expect(cyView.hiddenReviews).toBe(0);
    // Both got it the moment it was queued, so their order isn't fixed.
    expect(cyView.reviews.map((r: { name: string }) => r.name).sort()).toEqual(['Ben', 'Cy']);
  });

  it('hides every rating in a group that turned ratings off, and brings them back when it turns them on', async () => {
    const t = setup();
    const [ana, ben] = [await t.person('Ana'), await t.person('Ben')];
    const g = await t.group('Us', [ana, ben]);
    const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000'), toUserId: ben.id })).body.id;
    const d = (await t.call('GET', '/today', ben.session)).body.groups[0].today;
    await t.call('PATCH', `/deliveries/${d.id}`, ben.session, { rating: 4, note: 'Lovely', submit: true });

    expect((await t.call('PATCH', `/groups/${g}/settings`, ben.session, { ratings: false })).status).toBe(403);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { ratings: false });
    const anaRec = (await t.call('GET', `/recs/${rec}`, ana.session)).body;
    expect(anaRec.ratings).toBe(false);
    expect(anaRec.reviews[0]).toMatchObject({ rating: null, note: 'Lovely' });
    expect((await t.call('GET', '/history', ana.session)).body[0].ratings[0].rating).toBeNull();
    expect((await t.call('GET', '/today', ana.session)).body.activity[0]).toMatchObject({ rating: null, text: 'Lovely' });
    expect((await t.call('GET', '/today', ben.session)).body.groups[0].today).toMatchObject({ ratings: false, mine: { rating: null } });
    const refused = await t.call('PATCH', `/deliveries/${d.id}`, ben.session, { rating: 5, submit: true });
    expect(refused.status).toBe(400);
    expect(refused.body.error).toBe("Us doesn't use ratings. Write a note instead.");

    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { ratings: true });
    expect((await t.call('GET', `/recs/${rec}`, ana.session)).body.reviews[0].rating).toBe(4);
  });

  it('in a club without ratings, opens the others\' notes once someone has listened', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Work', [ana, ben, cy]);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club', ratings: false });
    const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const delivery = async (p: { session: string }) => (await t.call('GET', '/today', p.session)).body.groups[0].today;
    await t.call('PATCH', `/deliveries/${(await delivery(ben)).id}`, ben.session, { note: 'Track 4!', submit: true });
    const cyD = await delivery(cy);
    expect((await t.call('GET', `/recs/${rec}`, cy.session)).body).toMatchObject({ hiddenReviews: 1 });
    await t.call('PATCH', `/deliveries/${cyD.id}`, cy.session, { listened: true });
    const opened = (await t.call('GET', `/recs/${rec}`, cy.session)).body;
    expect(opened.hiddenReviews).toBe(0);
    expect(opened.reviews.find((r: { name: string }) => r.name === 'Ben').note).toBe('Track 4!');
  });
});

describe('what someone out of a club can see', () => {
  /**
   * Ana's album has reached Ben and Cy, and Cy's has reached Ana. Ana and Cy write something while
   * they're both in the club. An hour later Cy is out of it, and an hour after that Ana and Ben write more.
   */
  async function afterCyIsOut(how: 'left' | 'removed') {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Friends', [ana, ben, cy]);
    const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') })).body.id as string;
    const cyRec = (await t.call('POST', '/recs', cy.session, { groupId: g, albumId: await t.album('1001'), toUserId: ana.id })).body.id as string;
    const review = async (p: { id: string; session: string }, r: string, body: object) => {
      const d = t.db.prepare('SELECT id FROM deliveries WHERE rec_id = ? AND user_id = ?').get(r, p.id) as { id: string };
      expect((await t.call('PATCH', `/deliveries/${d.id}`, p.session, { ...body, submit: true })).status).toBe(200);
    };
    const comment = async (p: { session: string }, r: string, body: string) => expect((await t.call('POST', `/recs/${r}/comments`, p.session, { body })).status).toBe(200);
    await comment(cy, rec, 'Cy early');
    await comment(ana, rec, 'Ana early');
    await review(cy, rec, { rating: 3, note: 'Cy reviewed' });
    await comment(ana, cyRec, 'Thanks, Cy');

    t.clock.advanceHours(1);
    expect((await t.call('DELETE', `/groups/${g}/members/${cy.id}`, (how === 'left' ? cy : ana).session)).status).toBe(200);
    t.clock.advanceHours(1);
    await comment(ana, rec, 'Ana later');
    await review(ben, rec, { rating: 5, note: 'Ben later' });
    await comment(ana, cyRec, 'Ana later');
    await review(ana, cyRec, { rating: 1, note: 'Ana reviewed' });

    const page = async (p: { session: string }, r: string) => (await t.call('GET', `/recs/${r}`, p.session)).body;
    const shelf = async (p: { session: string }, r: string) => (await t.call('GET', '/history', p.session)).body.find((i: { recId: string }) => i.recId === r);
    const activity = async (p: { session: string }) => (await t.call('GET', '/today', p.session)).body.activity.map((a: { who: { name: string }; text: string }) => `${a.who.name}: ${a.text}`);
    return { t, g, ana, ben, cy, rec, cyRec, page, shelf, activity };
  }
  const bodies = (page: { comments: { body: string }[] }) => page.comments.map((c) => c.body);
  const reviewers = (page: { reviews: { name: string }[] }) => page.reviews.map((r) => r.name).sort();

  for (const how of ['left', 'removed'] as const) {
    it(`${how}: what the others had written by then, and nothing they write after`, async () => {
      const { ana, ben, cy, rec, cyRec, page, shelf, activity } = await afterCyIsOut(how);
      // An album they got.
      const got = await page(cy, rec);
      expect(bodies(got)).toEqual(['Cy early', 'Ana early']);
      expect(reviewers(got)).toEqual(['Cy']);
      expect(got.reviews[0]).toMatchObject({ rating: 3, note: 'Cy reviewed' });
      expect(got.myDelivery).toMatchObject({ commentCount: 2, unreadComments: 0 });
      expect(await shelf(cy, rec)).toMatchObject({ commentCount: 2, otherRatings: [] });
      // One they sent.
      const sent = await page(cy, cyRec);
      expect(bodies(sent)).toEqual(['Thanks, Cy']);
      expect(sent.reviews).toEqual([]);
      expect(await shelf(cy, cyRec)).toMatchObject({ commentCount: 1, ratings: [] });

      expect((await activity(cy)).sort()).toEqual(['Ana: Ana early', 'Ana: Thanks, Cy']);

      // The people still in it see everything, Cy's words too.
      expect(bodies(await page(ben, rec))).toEqual(['Cy early', 'Ana early', 'Ana later']);
      expect(reviewers(await page(ana, rec))).toEqual(['Ben', 'Cy']);
      expect((await shelf(ben, rec)).otherRatings).toHaveLength(1);
    });
  }

  it("shows none of the others' words when nobody knows when they left", async () => {
    const { t, cy, rec, cyRec, page, shelf, activity } = await afterCyIsOut('left');
    // Everyone who left before it was recorded.
    t.db.exec('DELETE FROM departures');
    expect(bodies(await page(cy, rec))).toEqual(['Cy early']);
    expect(reviewers(await page(cy, rec))).toEqual(['Cy']);
    expect(bodies(await page(cy, cyRec))).toEqual([]);
    expect(await shelf(cy, rec)).toMatchObject({ commentCount: 1, otherRatings: [] });
    expect(await activity(cy)).toEqual([]);
  });

  it('shows everything again once they come back, and leaving again counts from then', async () => {
    const { t, g, ana, cy, rec, cyRec, page, shelf, activity } = await afterCyIsOut('removed');
    const { inviteCode } = (await t.call('GET', '/groups', ana.session)).body[0];
    await t.call('POST', `/invites/${inviteCode}/join`, cy.session);
    expect(bodies(await page(cy, rec))).toEqual(['Cy early', 'Ana early', 'Ana later']);
    expect(reviewers(await page(cy, rec))).toEqual(['Ben', 'Cy']);
    expect(reviewers(await page(cy, cyRec))).toEqual(['Ana']);
    expect((await shelf(cy, rec)).otherRatings).toHaveLength(1);
    expect(await activity(cy)).toHaveLength(6);

    t.clock.advanceHours(1);
    await t.call('DELETE', `/groups/${g}/members/${cy.id}`, cy.session);
    t.clock.advanceHours(1);
    await t.call('POST', `/recs/${rec}/comments`, ana.session, { body: 'Ana last' });
    expect(bodies(await page(cy, rec))).toEqual(['Cy early', 'Ana early', 'Ana later']);
  });

  it('a review written by the time they left, until it changes', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy', { wrapPicks: false })];
    const g = await t.group('Friends', [ana, ben, cy]);
    const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const { id } = (await t.call('GET', '/today', ben.session)).body.groups[0].today;
    await t.call('PATCH', `/deliveries/${id}`, ben.session, { rating: 5, note: 'Loved it', submit: true });
    t.clock.advanceHours(1);
    await t.call('DELETE', `/groups/${g}/members/${cy.id}`, ana.session);
    const bens = async () => (await t.call('GET', `/recs/${rec}`, cy.session)).body.reviews.filter((r: { name: string }) => r.name === 'Ben');
    expect(await bens()).toMatchObject([{ rating: 5, note: 'Loved it' }]);
    expect((await t.call('GET', '/history', cy.session)).body[0].otherRatings).toMatchObject([{ rating: 5 }]);

    t.clock.advanceHours(1);
    await t.call('PATCH', `/deliveries/${id}`, ben.session, { rating: 2, note: 'Not anymore', submit: true });
    expect(await bens()).toEqual([]);
  });

  it("doesn't count reviews written after they left as waiting for their rating", async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy', { wrapPicks: false })];
    const g = await t.group('Work', [ana, ben, cy]);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
    const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const ds = [];
    for (const p of [ben, cy]) ds.push((await t.call('GET', '/today', p.session)).body.groups[0].today);
    await t.call('DELETE', `/groups/${g}/members/${cy.id}`, cy.session);
    t.clock.advanceHours(1);
    await t.call('PATCH', `/deliveries/${ds[0].id}`, ben.session, { rating: 5, note: 'Loved it', submit: true });
    expect((await t.call('GET', `/recs/${rec}`, cy.session)).body).toMatchObject({ hiddenReviews: 0, reviews: [{ name: 'Cy' }] });
    expect((await t.call('GET', '/history', cy.session)).body[0].hiddenReviews).toBe(0);
  });

  it('stops naming the members an album of theirs was still on its way to', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Friends', [ana, ben, cy]);
    t.clock.set('2026-12-01T03:00:00Z');
    const rec = (await t.call('POST', '/recs', cy.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const waitingFor = async () => (await t.call('GET', `/recs/${rec}`, cy.session)).body.waitingFor;
    expect(await waitingFor()).toHaveLength(2);
    await t.call('DELETE', `/groups/${g}/members/${cy.id}`, cy.session);
    expect(await waitingFor()).toEqual([]);
  });
});
