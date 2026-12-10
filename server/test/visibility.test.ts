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
