import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

async function pair() {
  const t = setup();
  const a = await t.person('Ana');
  const b = await t.person('Ben');
  const g = await t.group('Us', [a, b]);
  t.clock.set('2026-12-01T03:00:00Z');
  return { t, a, b, g };
}

describe("what a sender says about a pick: what it means and their favorite tracks", () => {
  it('keeps them a surprise until the album arrives, then shows them to the person it reached', async () => {
    const { t, a, b, g } = await pair();
    const albumId = await t.album('1000');
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId, toUserId: b.id, meaning: 'My summer of 2009.', favoriteTracks: ['1-2'] })).body.id;
    const queued = (await t.call('GET', '/queue', a.session)).body[0];
    expect(queued).toMatchObject({ meaning: 'My summer of 2009.', favoriteTracks: ['1-2'] });
    // Ben can't see any of it before it reaches him.
    expect(JSON.stringify((await t.call('GET', '/today', b.session)).body)).not.toContain('2009');
    expect((await t.call('GET', `/recs/${rec}`, b.session)).status).toBe(404);
    t.clock.set('2026-12-01T15:00:00Z');
    const today = (await t.call('GET', '/today', b.session)).body.groups[0].today;
    expect(today).toMatchObject({ meaning: 'My summer of 2009.', favoriteTracks: ['1-2'] });
    // Ben's own favorites are separate from Ana's.
    expect(today.mine.favoriteTracks).toEqual([]);
    expect((await t.call('GET', `/recs/${rec}`, b.session)).body).toMatchObject({ meaning: 'My summer of 2009.', favoriteTracks: ['1-2'] });
  });

  it('refuses a track the album does not have, and text that is too long', async () => {
    const { t, a, b, g } = await pair();
    const albumId = await t.album('1000');
    expect((await t.call('POST', '/recs', a.session, { groupId: g, albumId, toUserId: b.id, favoriteTracks: ['1-9'] })).status).toBe(400);
    expect((await t.call('POST', '/recs', a.session, { groupId: g, albumId, toUserId: b.id, favoriteTracks: 'nope' })).status).toBe(400);
    expect((await t.call('POST', '/recs', a.session, { groupId: g, albumId, toUserId: b.id, meaning: 'x'.repeat(501) })).status).toBe(400);
  });

  it('leaves both empty when the sender says nothing, and lets the sender change them later', async () => {
    const { t, a, b, g } = await pair();
    const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id })).body.id;
    expect((await t.call('GET', `/recs/${rec}`, a.session)).body).toMatchObject({ meaning: '', favoriteTracks: [] });
    expect((await t.call('PATCH', `/recs/${rec}`, a.session, { meaning: 'Still my favorite', favoriteTracks: ['1-1', '1-1', '1-2'] })).status).toBe(200);
    expect((await t.call('GET', `/recs/${rec}`, a.session)).body).toMatchObject({ meaning: 'Still my favorite', favoriteTracks: ['1-1', '1-2'] });
    expect((await t.call('PATCH', `/recs/${rec}`, b.session, { meaning: 'mine now' })).status).toBe(404);
    expect((await t.call('PATCH', `/recs/${rec}`, a.session, { favoriteTracks: ['2-1'] })).status).toBe(400);
  });
});
