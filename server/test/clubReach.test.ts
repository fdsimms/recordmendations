import { describe, expect, it } from 'vitest';
import { announce, deliverAllDue } from '../src/drops.ts';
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

describe('a pick for everyone that had reached only some of them when everyone began getting the same one', () => {
  /**
   * Ana's In Rainbows for everyone reached Ben at 7 AM New York time on December 1, and Ana made the group a club
   * before it was 7 AM for Wes in Los Angeles.
   */
  async function partway() {
    const t = setup();
    t.clock.set('2026-12-01T03:00:00Z');
    const [ana, ben, wes] = [await t.person('Ana'), await t.person('Ben'), await t.person('Wes', { timeZone: 'America/Los_Angeles' })];
    const g = await t.group('Work', [ana, ben, wes]);
    const today = async (who: { session: string }) => (await t.call('GET', '/today', who.session)).body.groups[0];
    const pick = async (who: { session: string }, appleId: string) => (await t.call('POST', '/recs', who.session, { groupId: g, albumId: await t.album(appleId) })).body as { id: string; deliveredNow: boolean };
    const queue = async (who: { session: string }) => ((await t.call('GET', '/queue', who.session)).body as { id: string }[]).map((r) => r.id);
    const rec = (await pick(ana, '1000')).id;
    t.clock.set('2026-12-01T12:30:00Z');
    expect((await today(ben)).today.recId).toBe(rec);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
    return { t, g, ana, ben, wes, today, pick, queue, rec };
  }

  it('still goes to the rest of them', async () => {
    const { t, ana, ben, wes, today, queue, rec } = await partway();
    expect(await queue(ana)).toEqual([rec]);
    expect((await t.call('GET', `/recs/${rec}`, ana.session)).body.waitingFor.map((p: { name: string }) => p.name)).toEqual(['Wes']);
    t.clock.set('2026-12-01T15:30:00Z');
    expect((await today(wes)).today.recId).toBe(rec);
    expect((await today(ben)).today.recId).toBe(rec);
    expect(await queue(ana)).toEqual([]);
  });

  it("gives way to the club's pick, and comes on the day the pick is their own", async () => {
    const { t, ana, wes, ben, today, pick, rec } = await partway();
    const bens = (await pick(ben, '1001')).id;
    const wess = (await pick(wes, '1002')).id;
    t.clock.set('2026-12-01T15:30:00Z');
    // Ben has had one today, which doesn't hold up a pick of Ben's own.
    expect((await today(wes)).today.recId).toBe(bens);
    t.clock.set('2026-12-02T15:30:00Z');
    const w = await today(wes);
    expect(w.myPick.recId).toBe(wess);
    expect(w.today.recId).toBe(rec);
    for (const p of [ana, ben]) expect((await today(p)).today.recId).toBe(wess);
  });

  it("keeps the day's pick for tomorrow once someone has had an album today", async () => {
    const { t, ana, ben, wes, today, pick } = await partway();
    t.clock.set('2026-12-01T15:30:00Z');
    expect((await today(ana)).openToday).toBe(false);
    const wess = await pick(wes, '1001');
    expect(wess.deliveredNow).toBe(false);
    expect((await today(ana)).today).toBeNull();
    t.clock.set('2026-12-02T15:30:00Z');
    for (const p of [ana, ben]) expect((await today(p)).today.recId).toBe(wess.id);
  });

  it("doesn't say everyone got it today, as the club's pick does", async () => {
    const { t, ben, pick } = await partway();
    const titles = async () => {
      const from = t.pusher.sent.length;
      await announce(t.ctx, deliverAllDue(t.ctx.db, t.ctx.now()));
      return t.pusher.sent.slice(from).map((p) => p.title);
    };
    t.clock.set('2026-12-01T15:30:00Z');
    expect(await titles()).toEqual(["Today's album from Ana in Work"]);
    t.clock.set('2026-12-02T02:00:00Z');
    await pick(ben, '1001');
    t.clock.set('2026-12-02T15:30:00Z');
    expect(await titles()).toEqual(["Today's album in Work: Ben's pick", "Today's album in Work: Ben's pick"]);
  });

  it("isn't for someone who joined after it first went out, nor said to be on its way to them", async () => {
    const { t, g, ana, wes, today, queue, rec } = await partway();
    const eve = await t.person('Eve');
    const { inviteCode } = (await t.call('GET', '/groups', ana.session)).body.find((x: { id: string }) => x.id === g);
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await t.call('POST', `/invites/${inviteCode}/join`, eve.session)).status).toBeLessThan(300);
    expect((await today(eve)).today).toBeNull();
    t.clock.set('2026-12-01T15:30:00Z');
    expect((await today(wes)).today.recId).toBe(rec);
    expect(await queue(ana)).toEqual([]);
    expect((await t.call('GET', `/recs/${rec}`, ana.session)).body.waitingFor).toEqual([]);
  });

  it("goes to nobody else once its sender stops it", async () => {
    const { t, ana, wes, today, rec } = await partway();
    expect((await t.call('DELETE', `/recs/${rec}`, ana.session)).status).toBeLessThan(300);
    t.clock.set('2026-12-01T15:30:00Z');
    expect((await today(wes)).today).toBeNull();
  });
});
