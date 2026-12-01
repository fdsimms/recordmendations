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
});
