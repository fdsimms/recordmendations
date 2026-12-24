import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

/** Ana, Ben and Cy, with an album from Ana to everyone that has arrived for Ben and Cy. */
async function delivered() {
  const t = setup();
  const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
  const g = await t.group('Trio', [ana, ben, cy]);
  const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') })).body.id as string;
  return { t, g, ana, ben, cy, rec };
}

describe('after someone is out of a club', () => {
  it('lets them read what they got, but not add to it or hear about it', async () => {
    const { t, g, ana, ben, cy, rec } = await delivered();
    await t.call('DELETE', `/groups/${g}/members/${cy.id}`, ana.session);
    const page = await t.call('GET', `/recs/${rec}`, cy.session);
    expect(page.status).toBe(200);
    expect(page.body.canPost).toBe(false);
    expect((await t.call('GET', `/recs/${rec}`, ben.session)).body.canPost).toBe(true);

    const before = t.pusher.sent.length;
    expect((await t.call('POST', `/recs/${rec}/comments`, cy.session, { body: 'Hello?' })).status).toBe(403);
    const d = page.body.myDelivery.id;
    expect((await t.call('PATCH', `/deliveries/${d}`, cy.session, { rating: 1, submit: true })).status).toBe(403);
    expect(t.pusher.sent.length).toBe(before);
    // Their own private notes on it still save.
    expect((await t.call('PATCH', `/deliveries/${d}`, cy.session, { note: 'Just for me' })).status).toBe(200);

    await t.call('POST', `/recs/${rec}/comments`, ben.session, { body: 'Lovely' });
    expect(t.pusher.sent.slice(before).map((p) => p.to)).toEqual(['ExponentPushToken[Ana]']);
  });

  it('sends them nothing about their own album either', async () => {
    const { t, g, ana, ben, cy, rec } = await delivered();
    await t.call('PUT', `/groups/${g}/admins/${ben.id}`, ana.session, { admin: true });
    await t.call('DELETE', `/groups/${g}/members/${ana.id}`, ben.session);
    const before = t.pusher.sent.length;
    await t.call('POST', `/recs/${rec}/comments`, ben.session, { body: 'Lovely' });
    const d = (await t.call('GET', `/recs/${rec}`, cy.session)).body.myDelivery.id;
    expect((await t.call('PATCH', `/deliveries/${d}`, cy.session, { rating: 4, note: 'Same', submit: true })).status).toBe(200);
    expect(t.pusher.sent.slice(before).map((p) => p.to)).not.toContain('ExponentPushToken[Ana]');
  });

  it('refuses a sender who left changing what they said', async () => {
    const { t, g, ana, rec } = await delivered();
    await t.call('DELETE', `/groups/${g}/members/${ana.id}`, ana.session);
    expect((await t.call('PATCH', `/recs/${rec}`, ana.session, { note: 'New words' })).status).toBe(403);
  });

  it('frees the places their albums took in a queue', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Trio', [ana, ben, cy]);
    t.clock.set('2026-12-01T03:00:00Z');
    const send = async (albumId: string, to: string) => (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album(albumId), toUserId: to })).status;
    expect([await send('1000', cy.id), await send('1001', cy.id), await send('1002', ben.id)]).toEqual([200, 200, 409]);
    await t.call('DELETE', `/groups/${g}/members/${cy.id}`, cy.session);
    expect((await t.call('GET', '/queue', ana.session)).body).toEqual([]);
    expect([await send('1002', ben.id), await send('1003', ben.id), await send('1004', ben.id)]).toEqual([200, 200, 409]);
  });
});
