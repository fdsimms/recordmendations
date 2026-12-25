import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

describe('the daily drop', () => {
  it('gives a queued album right away to someone with nothing yet today, then one a day', async () => {
    const t = setup();
    const frankie = await t.person('Frankie');
    const brittany = await t.person('Brittany');
    const g = await t.group('Us', [frankie, brittany]);
    const ids = [await t.album('1000'), await t.album('1001'), await t.album('1002')];
    const first = await t.call('POST', '/recs', frankie.session, { groupId: g, albumId: ids[0], toUserId: brittany.id, note: 'For your walk' });
    expect(first.body.deliveredNow).toBe(true);
    await t.call('POST', '/recs', frankie.session, { groupId: g, albumId: ids[1], toUserId: brittany.id });
    await t.call('POST', '/recs', frankie.session, { groupId: g, albumId: ids[2] }); // to everyone

    let today = (await t.call('GET', '/today', brittany.session)).body;
    expect(today.groups[0].today.album.title).toBe('In Rainbows');
    expect(today.groups[0].today.note).toBe('For your walk');
    expect(today.groups[0].waiting).toEqual([{ from: { id: frankie.id, name: 'Frankie', avatar: { color: null, emoji: null } }, count: 2 }]);
    expect(t.pusher.sent.filter((p) => p.to.includes('Brittany'))).toHaveLength(1);

    // 6 AM the next morning in New York: still yesterday's album.
    t.clock.set('2026-12-02T11:00:00Z');
    today = (await t.call('GET', '/today', brittany.session)).body;
    expect(today.dayKey).toBe('2026-12-01');
    expect(today.groups[0].today.album.title).toBe('In Rainbows');

    // 7 AM: the next one, in the order Frankie queued them.
    t.clock.set('2026-12-02T12:00:00Z');
    today = (await t.call('GET', '/today', brittany.session)).body;
    expect(today.groups[0].today.album.title).toBe('Blue');
    expect(today.backlog.map((d: any) => d.album.title)).toEqual(['In Rainbows']);
  });

  it('keeps an album queued in the evening for the next morning', async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    const g = await t.group('Us', [a, b]);
    t.clock.set('2026-12-01T23:30:00Z'); // 6:30 PM in New York
    const r = await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id });
    expect(r.body.deliveredNow).toBe(false);
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today).toBeNull();
    t.clock.set('2026-12-02T12:05:00Z');
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today.album.title).toBe('In Rainbows');
  });

  it('uses each person’s own time zone and drop hour', async () => {
    const t = setup();
    const a = await t.person('Ana', { timeZone: 'America/New_York' });
    const b = await t.person('Ben', { timeZone: 'Europe/Warsaw', dropHour: 9 });
    const g = await t.group('Us', [a, b]);
    t.clock.set('2026-12-01T07:30:00Z'); // 8:30 AM in Warsaw
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id });
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today).toBeNull();
    t.clock.set('2026-12-01T08:00:00Z'); // 9 AM in Warsaw
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today.dayKey).toBe('2026-12-01');
  });

  it('lets senders take turns in a group', async () => {
    const t = setup();
    const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Friends', [a, b, c]);
    t.clock.set('2026-12-01T03:00:00Z'); // the night before, so nothing drops while queueing
    for (const id of ['1000', '1001']) await t.call('POST', '/recs', b.session, { groupId: g, albumId: await t.album(id), toUserId: a.id });
    for (const id of ['1002', '1003']) await t.call('POST', '/recs', c.session, { groupId: g, albumId: await t.album(id), toUserId: a.id });
    const got: string[] = [];
    for (let day = 1; day <= 4; day++) {
      t.clock.set(`2026-12-0${day}T13:00:00Z`);
      got.push((await t.call('GET', '/today', a.session)).body.groups[0].today.from.name);
    }
    // Ben joined first, so his goes first; then they alternate.
    expect(got).toEqual(['Ben', 'Cy', 'Ben', 'Cy']);
  });

  it('sends an album for everyone to each member on their own day', async () => {
    const t = setup();
    const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Friends', [a, b, c]);
    const albumId = await t.album('1000');
    // Cy already has something today, so the album reaches Ben now and Cy tomorrow.
    await t.call('POST', '/recs', b.session, { groupId: g, albumId: await t.album('1001'), toUserId: c.id });
    await t.call('POST', '/recs', a.session, { groupId: g, albumId });
    let queue = (await t.call('GET', '/queue', a.session)).body;
    expect(queue[0].deliveredTo.map((p: any) => p.name)).toEqual(['Ben']);
    t.clock.advanceHours(24);
    await t.call('GET', '/today', c.session);
    queue = (await t.call('GET', '/queue', a.session)).body;
    expect(queue).toEqual([]);
    const detail = (await t.call('GET', `/recs/${(await t.call('GET', '/history', a.session)).body[0].recId}`, a.session)).body;
    expect(detail.reviews.map((r: any) => r.name)).toEqual(['Ben', 'Cy']);
  });

  it('stops a removed album from reaching anyone else, and keeps it where it arrived', async () => {
    const t = setup();
    const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Friends', [a, b, c]);
    await t.call('POST', '/recs', b.session, { groupId: g, albumId: await t.album('1001'), toUserId: c.id });
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    await t.call('DELETE', `/recs/${rec}`, a.session);
    t.clock.advanceHours(24);
    expect((await t.call('GET', '/today', c.session)).body.groups[0].today).toBeNull();
    expect((await t.call('GET', `/recs/${rec}`, b.session)).status).toBe(200);
  });

  it('refuses to send the same album to someone twice', async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    const g = await t.group('Us', [a, b]);
    const albumId = await t.album('1000');
    await t.call('POST', '/recs', a.session, { groupId: g, albumId, toUserId: b.id });
    const again = await t.call('POST', '/recs', a.session, { groupId: g, albumId, toUserId: b.id });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('They already got this album from Ana on Dec 1, 2026.');
  });

  it("doesn't say who sent someone an album when it hasn't reached the person asking", async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Us', [ana, ben, cy]);
    const albumId = await t.album('1000');
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId, toUserId: ben.id });
    const again = await t.call('POST', '/recs', cy.session, { groupId: g, albumId, toUserId: ben.id });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('They already got this album.');
  });

  it("doesn't say who sent someone an album the person asking hasn't opened yet", async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Us', [ana, ben, cy]);
    const albumId = await t.album('1000');
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId });
    const { today } = (await t.call('GET', '/today', cy.session)).body.groups[0];
    const send = async () => (await t.call('POST', '/recs', cy.session, { groupId: g, albumId, toUserId: ben.id })).body.error;
    expect(await send()).toBe('They already got this album.');
    await t.call('POST', `/deliveries/${today.id}/open`, cy.session);
    expect(await send()).toBe('They already got this album from Ana on Dec 1, 2026.');
  });

  it('puts the queue in the order the sender chose', async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    const g = await t.group('Us', [a, b]);
    t.clock.set('2026-12-01T03:00:00Z');
    const ids = [];
    for (const id of ['1000', '1001']) ids.push((await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album(id), toUserId: b.id })).body.id);
    await t.call('PUT', `/groups/${g}/queue`, a.session, { order: [ids[1], ids[0]] });
    expect((await t.call('GET', '/queue', a.session)).body.map((q: any) => q.album.title)).toEqual(['Blue', 'In Rainbows']);
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today.album.title).toBe('Blue');
  });

  it('keeps no more than two lined up at once, and makes room as they go out', async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    const g = await t.group('Us', [a, b]);
    t.clock.set('2026-12-01T03:00:00Z');
    for (const id of ['1000', '1001']) await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album(id), toUserId: b.id });
    const third = await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1002'), toUserId: b.id });
    expect(third.status).toBe(409);
    expect(third.body.error).toBe('You already have 2 lined up for Ben. Replace one of them, or wait until one goes out.');
    t.clock.set('2026-12-01T13:00:00Z');
    await t.call('GET', '/today', b.session); // the first goes out
    expect((await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1002'), toUserId: b.id })).status).toBe(200);
  });

  it('announces each album once, by push and by email when asked', async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben', { wrapPicks: false });
    await t.call('PATCH', '/me', b.session, { emailDrops: true, service: 'spotify' });
    const g = await t.group('Us', [a, b]);
    t.clock.set('2026-12-01T03:00:00Z');
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id, note: 'Loud' });
    const { deliverAllDue, announce } = await import('../src/drops.ts');
    t.clock.set('2026-12-01T12:00:00Z');
    await announce(t.ctx, deliverAllDue(t.db, t.clock.now()));
    await announce(t.ctx, deliverAllDue(t.db, t.clock.now()));
    const pushes = t.pusher.sent.filter((p) => p.to.includes('Ben'));
    expect(pushes).toHaveLength(1);
    expect(pushes[0].title).toBe("Today's album from Ana");
    expect(pushes[0].body).toBe('In Rainbows by Radiohead: "Loud"');
    const mail = t.mailer.sent.filter((m) => m.to === 'ben@example.com' && m.subject.startsWith("Today's album"));
    expect(mail).toHaveLength(1);
    expect(mail[0].text).toContain('https://open.spotify.com/search/Radiohead%20In%20Rainbows');
  });
});
