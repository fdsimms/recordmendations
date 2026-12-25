import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

/** An album club with Ana and Ben in New York and Wes in Los Angeles, at 3:30 AM in New York on Dec 1. */
async function club() {
  const t = setup();
  t.clock.set('2026-12-01T08:30:00Z');
  const [ana, ben, wes] = [await t.person('Ana'), await t.person('Ben'), await t.person('Wes', { timeZone: 'America/Los_Angeles' })];
  const g = await t.group('Work', [ana, ben, wes]);
  await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
  const today = async (who: { session: string }) => (await t.call('GET', '/today', who.session)).body.groups[0];
  const pick = async (who: { session: string }, appleId = '1000') => (await t.call('POST', '/recs', who.session, { groupId: g, albumId: await t.album(appleId) })).body as { id: string; deliveredNow: boolean };
  return { t, g, ana, ben, wes, today, pick };
}

describe('an album club pick reaching everyone', () => {
  it("waits for the morning when the day is already over for someone, so nobody misses it", async () => {
    const { t, ana, ben, wes, today, pick } = await club();
    t.clock.set('2026-12-02T01:00:00Z'); // 8 PM in New York, 5 PM in Los Angeles
    expect((await today(ana)).openToday).toBe(false);
    expect((await pick(ana)).deliveredNow).toBe(false);
    expect((await today(wes)).today).toBeNull();
    t.clock.set('2026-12-02T17:30:00Z');
    for (const p of [ben, wes]) expect((await today(p)).today.album.title).toBe('In Rainbows');
  });

  it("still goes out when only its sender's own day is over", async () => {
    const { t, ben, wes, ana, today, pick } = await club();
    await t.call('PATCH', '/me', ben.session, { timeZone: 'America/Los_Angeles' });
    t.clock.set('2026-12-02T01:00:00Z');
    expect((await today(ana)).openToday).toBe(true);
    expect((await pick(ana)).deliveredNow).toBe(true);
    for (const p of [ben, wes]) expect((await today(p)).today.album.title).toBe('In Rainbows');
  });

  it('goes to nobody else once its sender stops it', async () => {
    const { t, ana, ben, wes, today, pick } = await club();
    const rec = await pick(ben);
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await today(ana)).today.album.title).toBe('In Rainbows');
    await t.call('DELETE', `/recs/${rec.id}`, ben.session);
    t.clock.set('2026-12-01T17:30:00Z');
    expect((await today(wes)).today).toBeNull();
    expect((await today(ana)).today.album.title).toBe('In Rainbows');
  });

  it('sends an album two people lined up only once', async () => {
    const { t, ana, ben, wes, today, pick } = await club();
    await pick(ana);
    await pick(ben);
    t.clock.set('2026-12-01T17:30:00Z');
    for (const p of [ben, wes]) expect((await today(p)).today.from.name).toBe('Ana');
    await t.call('POST', `/deliveries/${(await today(ben)).today.id}/open`, ben.session);
    expect((await t.call('GET', '/queue', ben.session)).body).toEqual([]);
    t.clock.set('2026-12-02T17:30:00Z');
    for (const p of [ana, wes]) expect((await today(p)).today).toBeNull();
  });

  it("isn't said to be on its way to someone who joined after its day", async () => {
    const { t, ana, wes, today, pick } = await club();
    const rec = await pick(ana);
    t.clock.set('2026-12-01T13:00:00Z');
    await today(ana);
    const waiting = async () => (await t.call('GET', `/recs/${rec.id}`, ana.session)).body.waitingFor.map((p: { name: string }) => p.name);
    expect(await waiting()).toContain(wes.name);
    t.clock.set('2026-12-03T13:00:00Z');
    expect(await waiting()).toEqual([]);
  });
});
