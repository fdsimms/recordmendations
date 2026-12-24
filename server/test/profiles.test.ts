import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

describe('profiles', () => {
  it('shows only picks that have reached the reader, never one lined up', async () => {
    const t = setup();
    const [ana, ben] = [await t.person('Ana'), await t.person('Ben', { wrapPicks: false })];
    const g = await t.group('Us', [ana, ben]);
    t.clock.set('2026-12-01T03:00:00Z');
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000'), toUserId: ben.id });
    // Ben's day hasn't come round, so nothing has been delivered: it's still a surprise.
    let profile = (await t.call('GET', `/people/${ana.id}/profile`, ben.session)).body;
    expect(profile.sent).toBe(0);
    expect(JSON.stringify(profile)).not.toContain('In Rainbows');
    // Not even Ana's own profile lists it until it has reached someone.
    expect((await t.call('GET', `/people/${ana.id}/profile`, ana.session)).body.sent).toBe(0);
    t.clock.advanceHours(10);
    await t.call('GET', '/today', ben.session);
    profile = (await t.call('GET', `/people/${ana.id}/profile`, ben.session)).body;
    expect(profile.sent).toBe(1);
    expect(profile.picks[0].album.title).toBe('In Rainbows');
    expect(profile.groups).toEqual([{ id: g, name: 'Us' }]);
    expect((await t.call('GET', `/people/${ben.id}/profile`, ana.session)).body.sentToThem).toBe(1);
  });

  it('only shows people you share a group with, and nobody you blocked', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    await t.group('Us', [ana, ben]);
    expect((await t.call('GET', `/people/${cy.id}/profile`, ana.session)).status).toBe(404);
    expect((await t.call('GET', `/people/${cy.id}/profile`, cy.session)).status).toBe(200);
    await t.call('PUT', `/blocks/${ben.id}`, ana.session);
    expect((await t.call('GET', `/people/${ben.id}/profile`, ana.session)).status).toBe(404);
  });

  it('says when that person joined, not the reader', async () => {
    const t = setup();
    const [ana, ben] = [await t.person('Ana'), await t.person('Ben')];
    await t.group('Early', [ana]);
    const code = (await t.call('GET', '/groups', ana.session)).body[0].inviteCode;
    // 10 PM on Dec 31 in New York, already January in UTC.
    t.clock.set('2027-01-01T03:00:00Z');
    await t.call('POST', `/invites/${code}/join`, ben.session);
    expect((await t.call('GET', `/people/${ana.id}/profile`, ben.session)).body.since).toBe('2026-12-01');
    expect((await t.call('GET', `/people/${ben.id}/profile`, ana.session)).body.since).toBe('2026-12-31');
  });

  it("keeps an album club's ratings out of a profile until the reader has rated too", async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Work', [ana, ben, cy]);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') });
    const today = async (p: { session: string }) => (await t.call('GET', '/today', p.session)).body.groups[0].today;
    const benDelivery = await today(ben);
    await today(cy);
    await t.call('PATCH', `/deliveries/${benDelivery.id}`, ben.session, { rating: 5, submit: true });
    expect((await t.call('GET', `/people/${ana.id}/profile`, cy.session)).body.average).toBeNull();
    expect((await t.call('GET', `/groups/${g}/profile`, cy.session)).body.topPicks).toEqual([]);
    const cyDelivery = await today(cy);
    await t.call('PATCH', `/deliveries/${cyDelivery.id}`, cy.session, { rating: 3, submit: true });
    expect((await t.call('GET', `/people/${ana.id}/profile`, cy.session)).body.average).toBe(4);
    expect((await t.call('GET', `/groups/${g}/profile`, cy.session)).body.topPicks[0].average).toBe(4);
  });

  it("gives a group's page only to its members", async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Us', [ana, ben]);
    expect((await t.call('GET', `/groups/${g}/profile`, cy.session)).status).toBe(404);
    expect((await t.call('GET', `/groups/${g}/profile`, ana.session)).body.albums).toBe(0);
  });

  it('keeps the record player on until someone turns it off, for them alone', async () => {
    const t = setup();
    const [ana, ben] = [await t.person('Ana'), await t.person('Ben')];
    expect((await t.call('GET', '/me', ana.session)).body.recordPlayer).toBe(true);
    await t.call('PATCH', '/me', ana.session, { recordPlayer: false });
    await t.call('PATCH', '/me', ana.session, { name: 'Ana B' });
    expect((await t.call('GET', '/me', ana.session)).body.recordPlayer).toBe(false);
    expect((await t.call('GET', '/me', ben.session)).body.recordPlayer).toBe(true);
  });
});
