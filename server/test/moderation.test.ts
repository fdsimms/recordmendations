import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

/** Ana and Ben send each other albums; Cy is in the group too. Ana blocks Ben unless a test says otherwise. */
async function trio() {
  const t = setup();
  const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
  const g = await t.group('Friends', [a, b, c]);
  return { t, a, b, c, g };
}

describe('blocking', () => {
  it('hides the blocked person’s comments and notes from the person who blocked them, and only from them', async () => {
    const { t, a, b, c, g } = await trio();
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'Ben says hi' });
    await t.call('POST', `/recs/${rec}/comments`, c.session, { body: 'Cy says hi' });
    const bens = (await t.call('GET', '/today', b.session)).body.groups[0].today;
    await t.call('PATCH', `/deliveries/${bens.id}`, b.session, { rating: 5, note: 'Ben loved it', submit: true });

    expect((await t.call('PUT', `/blocks/${b.id}`, a.session)).body.map((p: any) => p.name)).toEqual(['Ben']);
    const mine = (await t.call('GET', `/recs/${rec}`, a.session)).body;
    expect(mine.comments.map((x: any) => x.body)).toEqual(['Cy says hi']);
    expect(JSON.stringify(mine.reviews)).not.toContain('Ben loved it');
    // Cy still sees Ben, and Ben isn't told: his own view is unchanged.
    expect((await t.call('GET', `/recs/${rec}`, c.session)).body.comments).toHaveLength(2);
    expect((await t.call('GET', `/recs/${rec}`, b.session)).body.comments).toHaveLength(2);
    // Nor in Ana's activity feed.
    expect(JSON.stringify((await t.call('GET', '/today', a.session)).body.activity)).not.toContain('Ben');
  });

  it('stops notifying about the blocked person’s comments', async () => {
    const { t, a, b, g } = await trio();
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    await t.call('PUT', `/blocks/${b.id}`, a.session);
    const before = t.pusher.sent.length;
    await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'Hello?' });
    const after = t.pusher.sent.slice(before).filter((m) => m.title.startsWith('Ben on'));
    expect(after.some((m) => m.to.includes('Ana'))).toBe(false);
    // Cy never blocked Ben, so Cy is still told.
    expect(after.some((m) => m.to.includes('Cy'))).toBe(true);
  });

  it('stops the blocked person’s albums from reaching the person who blocked them', async () => {
    const { t, a, b, g } = await trio();
    await t.call('PUT', `/blocks/${a.id}`, b.session);
    // Ben blocked Ana, so Ana's album doesn't reach him, but still reaches Cy.
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') });
    const today = (await t.call('GET', '/today', b.session)).body;
    expect(today.groups[0].today).toBeNull();
    expect(today.groups[0].waiting).toEqual([]);
    const cy = (await t.call('GET', '/today', (await t.person('Cy')).session)).body;
    expect(cy.groups[0].today).not.toBeNull();
  });

  it('stops notifying about, and showing another app, an album a blocked person sent', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Trio', [ana, ben, cy]);
    const rec = (await t.call('POST', '/recs', ben.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const key = (await t.call('POST', '/me/status-key', ana.session)).body.key;
    const onStatus = async () => (await t.call('GET', '/status', key)).body.groups[0].today;
    expect((await onStatus()).title).toBe('In Rainbows');
    await t.call('PUT', `/blocks/${ben.id}`, ana.session, {});
    const before = t.pusher.sent.length;
    await t.call('POST', `/recs/${rec}/comments`, cy.session, { body: 'Nice one' });
    expect(t.pusher.sent.slice(before).map((p) => p.to)).toEqual(['ExponentPushToken[Ben]']);
    expect(await onStatus()).toBeNull();
  });

  it('hides an album already delivered, and refuses a comment on it', async () => {
    const { t, a, b, g } = await trio();
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today).not.toBeNull();
    await t.call('PUT', `/blocks/${a.id}`, b.session);
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today).toBeNull();
    expect((await t.call('GET', `/recs/${rec}`, b.session)).status).toBe(404);
    expect((await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'x' })).status).toBe(404);
    expect((await t.call('GET', '/history', b.session)).body).toEqual([]);
  });

  it('gives no club pick from someone they blocked, and lets everyone else have it', async () => {
    const { t, a, b, c, g } = await trio();
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { mode: 'club' });
    await t.call('PUT', `/blocks/${a.id}`, b.session);
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') });
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today).toBeNull();
    expect((await t.call('GET', '/today', c.session)).body.groups[0].today).not.toBeNull();
  });

  it('can be undone, and only for someone they share a group with', async () => {
    const { t, a, b } = await trio();
    await t.call('PUT', `/blocks/${b.id}`, a.session);
    expect((await t.call('GET', '/me/blocks', a.session)).body).toHaveLength(1);
    expect((await t.call('DELETE', `/blocks/${b.id}`, a.session)).body).toEqual([]);
    const stranger = await t.person('Zed');
    expect((await t.call('PUT', `/blocks/${stranger.id}`, a.session)).status).toBe(404);
    expect((await t.call('PUT', `/blocks/${a.id}`, a.session)).status).toBe(400);
  });
});

describe('reporting', () => {
  it('saves a report and emails it, with what was written', async () => {
    const { t, a, b, g } = await trio();
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const cm = (await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'something nasty' })).body.comments[0].id;
    const r = await t.call('POST', '/reports', a.session, { kind: 'comment', id: cm, reason: 'harassment', details: 'again' });
    expect(r.status).toBe(200);
    const row = t.db.prepare('SELECT * FROM reports').get() as any;
    expect(row).toMatchObject({ reporter_id: a.id, subject_id: b.id, kind: 'comment', reason: 'harassment', excerpt: 'something nasty' });
    const mail = t.mailer.sent.at(-1)!;
    expect(mail.to).toBe('reports@example.com');
    expect(mail.text).toContain('something nasty');
    expect(mail.text).toContain('ben@example.com');
  });

  it('only takes reports about what the reporter can see, and not about themselves', async () => {
    const { t, a, b, c, g } = await trio();
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id })).body.id;
    // Cy hasn't been sent it, so can't report anything about it.
    expect((await t.call('POST', '/reports', c.session, { kind: 'rec', id: rec, reason: 'spam' })).status).toBe(404);
    expect((await t.call('POST', '/reports', a.session, { kind: 'person', id: a.id, reason: 'spam' })).status).toBe(400);
    expect((await t.call('POST', '/reports', a.session, { kind: 'person', id: b.id, reason: 'nonsense' })).status).toBe(400);
    expect((await t.call('POST', '/reports', a.session, { kind: 'person', id: (await t.person('Zed')).id, reason: 'spam' })).status).toBe(404);
    expect((await t.call('POST', '/reports', a.session, { kind: 'person', id: b.id, reason: 'spam' })).status).toBe(200);
  });

  it('keeps the report when the reported person deletes their account', async () => {
    const { t, a, b } = await trio();
    await t.call('POST', '/reports', a.session, { kind: 'person', id: b.id, reason: 'other', details: 'x' });
    await t.call('DELETE', '/me', b.session);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM reports').get()).toEqual({ n: 1 });
  });
});

describe('reports for a group’s admins', () => {
  it('shows an admin the open reports about their group, without who reported, and lets them mark one handled', async () => {
    const { t, a, b, c, g } = await trio();
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const cm = (await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'something nasty' })).body.comments[0].id;
    await t.call('POST', '/reports', c.session, { kind: 'comment', id: cm, reason: 'spam' });
    const open = (await t.call('GET', `/groups/${g}/reports`, a.session)).body;
    expect(open).toHaveLength(1);
    expect(open[0]).toMatchObject({ kind: 'comment', reason: 'spam', excerpt: 'something nasty', about: { name: 'Ben' } });
    // The reporter's id or name as a whole value: a bare 'Cy' can turn up inside a random id.
    expect(JSON.stringify(open)).not.toContain(c.id);
    expect(JSON.stringify(open)).not.toContain('"Cy"');
    expect((await t.call('POST', `/groups/${g}/reports/${open[0].id}/resolve`, a.session)).body).toEqual([]);
    expect((await t.call('GET', `/groups/${g}/reports`, a.session)).body).toEqual([]);
  });

  it('keeps reports from members who aren’t admins, and from the person reported', async () => {
    const { t, a, b, c, g } = await trio();
    await t.call('POST', '/reports', c.session, { kind: 'person', id: b.id, reason: 'harassment', groupId: g });
    expect((await t.call('GET', `/groups/${g}/reports`, c.session)).status).toBe(403);
    await t.call('PUT', `/groups/${g}/admins/${b.id}`, a.session, { admin: true });
    // Ben is an admin now, but a report about him isn't his to review.
    expect((await t.call('GET', `/groups/${g}/reports`, b.session)).body).toEqual([]);
    expect((await t.call('GET', `/groups/${g}/reports`, a.session)).body).toHaveLength(1);
    const id = (await t.call('GET', `/groups/${g}/reports`, a.session)).body[0].id;
    expect((await t.call('POST', `/groups/${g}/reports/${id}/resolve`, c.session)).status).toBe(403);
  });
});
