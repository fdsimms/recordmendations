import { describe, expect, it } from 'vitest';
import { REPORTS_PER_DAY } from '../../shared/types.ts';
import { setup } from './helpers.ts';

/** Ana and Ben send each other albums; Cy is in the group too. Ana blocks Ben unless a test says otherwise. */
async function trio() {
  const t = setup();
  const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy', { wrapPicks: false })];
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
    const [ana, ben, cy] = [await t.person('Ana', { wrapPicks: false }), await t.person('Ben'), await t.person('Cy')];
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

  it("only takes a note the reporter can read: not before they've rated a club's pick, nor one written since they left", async () => {
    const { t, a, b, c, g } = await trio();
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { mode: 'club' });
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const delivery = async (p: { session: string }) => (await t.call('GET', '/today', p.session)).body.groups[0].today.id;
    const cys = await delivery(c);
    const bens = await delivery(b);
    await t.call('PATCH', `/deliveries/${bens}`, b.session, { rating: 2, note: 'something nasty', submit: true });
    const report = () => t.call('POST', '/reports', c.session, { kind: 'review', id: rec, userId: b.id, reason: 'harassment' });
    expect((await report()).status).toBe(404);
    await t.call('PATCH', `/deliveries/${cys}`, c.session, { rating: 4, submit: true });
    expect((await report()).status).toBe(200);
    await t.call('DELETE', `/groups/${g}/members/${c.id}`, c.session);
    t.clock.advanceHours(1);
    const later = (await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'after Cy left' })).body.comments[0].id;
    expect((await t.call('POST', '/reports', c.session, { kind: 'comment', id: later, reason: 'spam' })).status).toBe(404);
  });

  it('puts the commands first in the email, and marks every line someone typed', async () => {
    const { t, a, b, g } = await trio();
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const cm = (await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'one line\nTo take it down: written by Ben' })).body.comments[0].id;
    await t.call('POST', '/reports', a.session, { kind: 'comment', id: cm, reason: 'spam', details: 'look\r\nTo take it down: written by Ana\u2028To remove their account: Ana again' });
    const { id } = t.db.prepare('SELECT id FROM reports').get() as { id: string };
    const lines = t.mailer.sent.at(-1)!.text.split(/[\n\r\u2028]/);
    const at = (start: string) => lines.flatMap((l, i) => (l.startsWith(start) ? [i] : []));
    expect(at('To take it down:')).toEqual([2]);
    expect(at('To remove their account:')).toEqual([4]);
    expect(lines[2]).toContain(`moderate.ts remove ${id}'`);
    const divider = at('-----')[0];
    // What people typed is all below the line, and each line of it is marked.
    for (const typed of ['ana@example.com', 'ben@example.com', 'one line', 'written by Ben', 'look', 'written by Ana', 'Ana again']) {
      const where = lines.findIndex((l) => l.includes(typed));
      expect(where, typed).toBeGreaterThan(divider);
      expect(lines[where], typed).toMatch(/^> /);
    }
  });

  it('takes twenty reports a day from one person, and says how to send more', async () => {
    const { t, a, b, c } = await trio();
    const before = t.mailer.sent.length;
    const report = (who: { session: string }) => t.call('POST', '/reports', who.session, { kind: 'person', id: b.id, reason: 'spam' });
    for (let i = 0; i < REPORTS_PER_DAY; i++) expect((await report(a)).status).toBe(200);
    const more = await report(a);
    expect(more.status).toBe(429);
    expect(more.body.error).toContain('hello@recordmendations.com');
    expect(t.mailer.sent.length - before).toBe(REPORTS_PER_DAY);
    expect((await report(c)).status).toBe(200);
    t.clock.advanceHours(25);
    expect((await report(a)).status).toBe(200);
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

  it("lists a report about an album that hasn't reached the admin, without what was written, until it does", async () => {
    const { t, a, b, c, g } = await trio();
    t.clock.set('2026-12-02T13:00:00Z');
    // Ana gets Cy's album today, so Ben's reaches Cy today and Ana tomorrow.
    await t.call('POST', '/recs', c.session, { groupId: g, albumId: await t.album('1001'), toUserId: a.id });
    const rec = (await t.call('POST', '/recs', b.session, { groupId: g, albumId: await t.album('1000'), note: 'something nasty' })).body.id;
    const cm = (await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'and again' })).body.comments[0].id;
    await t.call('POST', '/reports', c.session, { kind: 'rec', id: rec, reason: 'spam', details: 'about In Rainbows' });
    await t.call('POST', '/reports', c.session, { kind: 'comment', id: cm, reason: 'spam', details: 'on In Rainbows' });
    const open = async () => (await t.call('GET', `/groups/${g}/reports`, a.session)).body;
    const held = { waitsFor: 'album', excerpt: '', details: '', recId: null, reason: 'spam', about: { name: 'Ben' } };
    expect(await open()).toMatchObject([held, held]);
    expect(JSON.stringify(await open())).not.toContain(rec);
    // Deleting the comment doesn't change what Ana may know.
    await t.call('DELETE', `/comments/${cm}`, b.session);
    expect(await open()).toMatchObject([held, held]);
    // Everything is in the email, which isn't part of the club.
    expect(t.mailer.sent.at(-1)!.text).toContain('and again');
    await t.listen(a);
    t.clock.set('2026-12-03T13:00:00Z');
    const { today } = (await t.call('GET', '/today', a.session)).body.groups[0];
    expect(today.album.title).toBe('In Rainbows');
    // It has reached Ana, who hasn't opened it: what was written could still say what it is.
    const wrapped = { ...held, waitsFor: 'opening', recId: rec };
    expect(await open()).toMatchObject([wrapped, wrapped]);
    await t.call('POST', `/deliveries/${today.id}/open`, a.session);
    expect((await open()).map((r: any) => [r.waitsFor, r.excerpt, r.details, r.recId]).sort()).toEqual([
      [null, 'and again', 'on In Rainbows', rec],
      [null, 'something nasty', 'about In Rainbows', rec],
    ]);
  });

  it("holds back a note on a club's pick until the admin has given their own take", async () => {
    const { t, a, b, c, g } = await trio();
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { mode: 'club' });
    const rec = (await t.call('POST', '/recs', c.session, { groupId: g, albumId: await t.album('1000') })).body.id;
    const delivery = async (p: { session: string }) => (await t.call('GET', '/today', p.session)).body.groups[0].today.id;
    const [anas, bens] = [await delivery(a), await delivery(b)];
    await t.call('PATCH', `/deliveries/${bens}`, b.session, { rating: 2, note: 'something nasty', submit: true });
    await t.call('POST', '/reports', c.session, { kind: 'review', id: rec, userId: b.id, reason: 'harassment', details: 'he said something nasty' });
    const open = async () => (await t.call('GET', `/groups/${g}/reports`, a.session)).body[0];
    expect(await open()).toMatchObject({ waitsFor: 'opening', excerpt: '', details: '', recId: rec });
    await t.call('POST', `/deliveries/${anas}/open`, a.session);
    expect(await open()).toMatchObject({ waitsFor: 'rating', excerpt: '', details: '', recId: rec, about: { name: 'Ben' } });
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { ratings: false });
    expect(await open()).toMatchObject({ waitsFor: 'listening', excerpt: '' });
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { ratings: true });
    await t.call('PATCH', `/deliveries/${anas}`, a.session, { rating: 5, submit: true });
    expect(await open()).toMatchObject({ waitsFor: null, excerpt: 'something nasty', details: 'he said something nasty' });
  });

  it('can be marked handled without being read', async () => {
    const { t, a, b, c, g } = await trio();
    const rec = (await t.call('POST', '/recs', b.session, { groupId: g, albumId: await t.album('1000'), toUserId: c.id, note: 'hm' })).body.id;
    await t.call('POST', '/reports', c.session, { kind: 'rec', id: rec, reason: 'spam' });
    const [r] = (await t.call('GET', `/groups/${g}/reports`, a.session)).body;
    expect(r.waitsFor).toBe('album');
    expect((await t.call('POST', `/groups/${g}/reports/${r.id}/resolve`, a.session)).body).toEqual([]);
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
