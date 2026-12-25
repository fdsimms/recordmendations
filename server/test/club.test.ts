import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

/** Ana (who starts the group), Ben, Cy and Dee in an album club, with Ben and Cy's picks queued the night before. */
async function club() {
  const t = setup();
  const [ana, ben, cy, dee] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy', { wrapPicks: false }), await t.person('Dee')];
  const g = await t.group('Work', [ana, ben, cy, dee]);
  expect((await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' })).status).toBe(200);
  t.clock.set('2026-12-01T03:00:00Z'); // 10 PM the night before in New York: nothing drops while queueing
  const pick = async (who: { session: string }, appleId: string) => (await t.call('POST', '/recs', who.session, { groupId: g, albumId: await t.album(appleId) })).body;
  const ben1 = await pick(ben, '1000');
  const cy1 = await pick(cy, '1001');
  const ben2 = await pick(ben, '1002');
  return { t, g, ana, ben, cy, dee, ben1, cy1, ben2 };
}

const todayFor = async (t: ReturnType<typeof setup>, who: { session: string }) => (await t.call('GET', '/today', who.session)).body.groups[0];

describe('album club', () => {
  it('gives the whole group the same album, the pick passing from member to member', async () => {
    const { t, ana, ben, cy, dee } = await club();
    const titles: string[][] = [];
    for (const day of ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04']) {
      t.clock.set(`${day}T13:00:00Z`);
      const row = [];
      for (const p of [ana, ben, cy, dee]) {
        const g = await todayFor(t, p);
        row.push(g.today ? `${g.today.album.title} (${g.today.from.name})` : g.myPick ? `my pick: ${g.myPick.album.title}` : '-');
      }
      titles.push(row);
    }
    expect(titles).toEqual([
      // Ben joined before Cy, so his pick goes first; Dee has nothing queued, so her turn passes.
      ['In Rainbows (Ben)', 'my pick: In Rainbows', 'In Rainbows (Ben)', 'In Rainbows (Ben)'],
      ['Blue (Cy)', 'Blue (Cy)', 'my pick: Blue', 'Blue (Cy)'],
      ['Kind of Blue (Ben)', 'my pick: Kind of Blue', 'Kind of Blue (Ben)', 'Kind of Blue (Ben)'],
      ['-', '-', '-', '-'],
    ]);
  });

  it('shows the picker how far their pick has gone round', async () => {
    const { t, ana, ben } = await club();
    t.clock.set('2026-12-01T13:00:00Z');
    const d = (await todayFor(t, ana)).today;
    await t.call('PATCH', `/deliveries/${d.id}`, ana.session, { rating: 4, submit: true });
    // Only Ana has opened the app (or reached the minute job) so far today.
    expect((await todayFor(t, ben)).myPick).toMatchObject({ delivered: 1, listened: 1, members: 3 });
  });

  it('keeps one conversation that everyone who got it can see', async () => {
    const { t, ana, ben, cy, ben1 } = await club();
    t.clock.set('2026-12-01T13:00:00Z');
    await todayFor(t, ana);
    await todayFor(t, cy);
    await t.call('POST', `/recs/${ben1.id}/comments`, ana.session, { body: 'Track 4!' });
    const detail = (await t.call('GET', `/recs/${ben1.id}`, cy.session)).body;
    expect(detail.comments.map((c: { body: string }) => c.body)).toEqual(['Track 4!']);
    expect(detail.myDelivery.club).toBe(true);
    expect((await t.call('GET', `/recs/${ben1.id}`, ben.session)).body.club).toBe(true);
  });

  it('shows others\' ratings on the shelf only once you have rated the pick yourself', async () => {
    const { t, ana, cy, ben1 } = await club();
    t.clock.set('2026-12-01T13:00:00Z');
    const rate = async (who: { session: string }, rating: number) => {
      const d = (await todayFor(t, who)).today;
      await t.call('PATCH', `/deliveries/${d.id}`, who.session, { rating, submit: true });
    };
    const others = async (who: { session: string }) =>
      (await t.call('GET', '/history', who.session)).body.find((h: { recId: string }) => h.recId === ben1.id).otherRatings.map((o: { who: { name: string }; rating: number }) => `${o.who.name} ${o.rating}`);
    await rate(ana, 4);
    await todayFor(t, cy);
    expect(await others(cy)).toEqual([]);
    await rate(cy, 5);
    expect(await others(cy)).toEqual(['Ana 4']);
    expect(await others(ana)).toEqual(['Cy 5']);
  });

  it('counts the held-back reviews on the shelf, and sends what someone wrote only once you have rated', async () => {
    const { t, ana, cy, ben1 } = await club();
    t.clock.set('2026-12-01T13:00:00Z');
    const rate = async (who: { session: string }, body: object) => {
      const d = (await todayFor(t, who)).today;
      await t.call('PATCH', `/deliveries/${d.id}`, who.session, { ...body, submit: true });
    };
    const tile = async (who: { session: string }) => (await t.call('GET', '/history', who.session)).body.find((h: { recId: string }) => h.recId === ben1.id);
    await rate(ana, { rating: 4, note: 'Slow burn.' });
    await todayFor(t, cy);
    const held = await tile(cy);
    expect(held.hiddenReviews).toBe(1);
    expect(held.otherRatings).toEqual([]);
    expect(JSON.stringify(held)).not.toContain('Slow burn.');
    await rate(cy, { rating: 5 });
    const open = await tile(cy);
    expect(open.hiddenReviews).toBe(0);
    expect(open.otherRatings[0].review.note).toBe('Slow burn.');
  });

  it('keeps queued picks a surprise until their turn', async () => {
    const { t, ana, cy1 } = await club();
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await t.call('GET', `/recs/${cy1.id}`, ana.session)).status).toBe(404);
    const today = await todayFor(t, ana);
    expect(JSON.stringify(today.waiting)).not.toContain('Blue');
    expect(today.waiting.map((w: { from: { name: string }; count: number }) => `${w.from.name} ${w.count}`).sort()).toEqual(['Ben 1', 'Cy 1']);
  });

  it('gives each member the same pick on their own morning, whatever their time zone', async () => {
    const t = setup();
    const ana = await t.person('Ana', { timeZone: 'America/New_York' });
    const piotr = await t.person('Piotr', { timeZone: 'Europe/Warsaw' });
    const ben = await t.person('Ben');
    const g = await t.group('Work', [ana, piotr, ben]);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
    t.clock.set('2026-12-01T03:00:00Z');
    await t.call('POST', '/recs', ben.session, { groupId: g, albumId: await t.album('1000') });
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1001') });
    // Ana started the group, so her pick goes first: Piotr in Warsaw gets it hours before Ben in New York.
    t.clock.set('2026-12-01T06:30:00Z'); // 7:30 AM in Warsaw, 1:30 AM in New York
    expect((await todayFor(t, piotr)).today.album.title).toBe('Blue');
    expect((await todayFor(t, ben)).today).toBeNull();
    t.clock.set('2026-12-01T12:30:00Z'); // 7:30 AM in New York
    expect((await todayFor(t, ben)).today.album.title).toBe('Blue');
  });

  it('sends every pick to the whole group and refuses an album the group already had', async () => {
    const { t, g, ana, dee, ben1 } = await club();
    t.clock.set('2026-12-01T13:00:00Z');
    await todayFor(t, ana);
    // A screen from before the club gave everyone the same pick: what's written with it is for Ana alone.
    const direct = await t.call('POST', '/recs', dee.session, { groupId: g, albumId: await t.album('1003'), toUserId: ana.id, note: 'Only you, Ana' });
    expect(direct.status).toBe(409);
    expect(direct.body.error).toBe("Everyone in Work now gets the same pick, so this would go to everyone. If that's fine, close this and add it again.");
    expect((await t.call('GET', '/queue', dee.session)).body).toEqual([]);
    await t.call('POST', `/deliveries/${(await todayFor(t, dee)).today.id}/open`, dee.session);
    const again = await t.call('POST', '/recs', dee.session, { groupId: g, albumId: (await t.call('GET', `/recs/${ben1.id}`, ana.session)).body.album.id });
    expect(again.status).toBe(409);
    expect(again.body.error).toBe('The club already had this album on Dec 1, 2026.');
  });

  it('lets someone line up the album that is on its way to them, and says nothing until it arrives', async () => {
    const t = setup();
    const ana = await t.person('Ana', { timeZone: 'America/New_York' });
    const piotr = await t.person('Piotr', { timeZone: 'Europe/Warsaw' });
    const ben = await t.person('Ben');
    const g = await t.group('Work', [ana, piotr, ben]);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
    t.clock.set('2026-12-01T03:00:00Z');
    const blue = await t.album('1001');
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId: blue });
    t.clock.set('2026-12-01T06:30:00Z'); // 7:30 AM in Warsaw, 1:30 AM in New York
    const piotrs = (await todayFor(t, piotr)).today;
    expect(piotrs.album.title).toBe('Blue');
    await t.call('POST', `/deliveries/${piotrs.id}/open`, piotr.session);
    // Piotr has opened it, so Piotr is told. Ben gets it in a few hours: the answer is the same as for any other album.
    expect((await t.call('POST', '/recs', piotr.session, { groupId: g, albumId: blue })).body.error).toBe('The club already had this album on Dec 1, 2026.');
    const bens = await t.call('POST', '/recs', ben.session, { groupId: g, albumId: blue });
    expect(bens).toMatchObject({ status: 200, body: { deliveredNow: false } });
    const queue = async () => (await t.call('GET', '/queue', ben.session)).body.map((q: { album: { title: string } }) => q.album.title);
    expect(await queue()).toEqual(['Blue']);
    t.clock.set('2026-12-01T12:30:00Z'); // 7:30 AM in New York
    const { today } = await todayFor(t, ben);
    expect(today).toMatchObject({ album: { title: 'Blue' }, from: { name: 'Ana' } });
    // Still wrapped, so nothing says yet that it's the one Ben lined up.
    expect(await queue()).toEqual(['Blue']);
    await t.call('DELETE', `/recs/${bens.body.id}`, ben.session);
    expect((await t.call('POST', '/recs', ben.session, { groupId: g, albumId: blue })).status).toBe(200);
    await t.call('POST', `/deliveries/${today.id}/open`, ben.session);
    expect(await queue()).toEqual([]);
    expect((await t.call('POST', '/recs', ben.session, { groupId: g, albumId: blue })).status).toBe(409);
    // The one Ben lined up never goes out.
    t.clock.set('2026-12-02T13:00:00Z');
    expect((await todayFor(t, piotr)).today).toBeNull();
  });

  it('tells someone about an album the club had on a day they missed', async () => {
    const { t, g, ana, dee, ben1 } = await club();
    t.clock.set('2026-12-01T13:00:00Z');
    await todayFor(t, ana);
    const albumId = (await t.call('GET', `/recs/${ben1.id}`, ana.session)).body.album.id;
    t.clock.set('2026-12-02T01:00:00Z'); // 8 PM in New York: Dee never opened the app, and the day's window is over
    expect((await t.call('POST', '/recs', dee.session, { groupId: g, albumId })).body.error).toBe('The club already had this album on Dec 1, 2026.');
  });

  it('counts the picks someone has lined up themselves, apart from the ones waiting for them', async () => {
    const { t, g, ana, ben } = await club();
    t.clock.set('2026-12-01T13:00:00Z');
    expect(await todayFor(t, ana)).toMatchObject({ myLinedUp: 0 });
    // Ben's first pick is today's, so one is left, and it isn't among the ones waiting for Ben.
    const bens = await todayFor(t, ben);
    expect(bens.myLinedUp).toBe(1);
    expect(bens.waiting.map((w: { from: { name: string } }) => w.from.name)).toEqual(['Cy']);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'each' });
    expect(await todayFor(t, ben)).toMatchObject({ myLinedUp: 0 });
  });

  it('takes a pick out of the queue once its turn comes', async () => {
    const { t, ben } = await club();
    expect((await t.call('GET', '/queue', ben.session)).body.map((q: { album: { title: string } }) => q.album.title)).toEqual(['In Rainbows', 'Kind of Blue']);
    t.clock.set('2026-12-01T13:00:00Z');
    await t.call('GET', '/today', ben.session);
    expect((await t.call('GET', '/queue', ben.session)).body.map((q: { album: { title: string } }) => q.album.title)).toEqual(['Kind of Blue']);
  });

  it("lets only the group's admins change how it works", async () => {
    const { t, g, ben } = await club();
    const res = await t.call('PATCH', `/groups/${g}/settings`, ben.session, { mode: 'each' });
    expect(res.status).toBe(403);
    expect(res.body.error).toBe("Only the club's admins can change how its picks go out.");
  });
});

describe('how often a group gets an album', () => {
  async function pair(cadence: string, weeklyDay?: number) {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    const g = await t.group('Us', [a, b]);
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { cadence, ...(weeklyDay !== undefined ? { weeklyDay } : {}) });
    return { t, a, b, g };
  }

  it('skips weekends for a weekdays group', async () => {
    const { t, a, b, g } = await pair('weekdays');
    t.clock.set('2026-12-05T14:00:00Z'); // Saturday, 9 AM in New York
    const r = await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id });
    expect(r.body.deliveredNow).toBe(false);
    const sat = await todayFor(t, b);
    expect(sat).toMatchObject({ today: null, dropToday: false, nextDropDay: '2026-12-07' });
    t.clock.set('2026-12-07T13:00:00Z'); // Monday
    expect((await todayFor(t, b)).today.album.title).toBe('In Rainbows');
  });

  it('gives a weekly group its album on its day only', async () => {
    const { t, a, b, g } = await pair('weekly', 5); // Fridays
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id });
    expect((await todayFor(t, b)).today).toBeNull(); // Tuesday
    t.clock.set('2026-12-04T13:00:00Z');
    expect((await todayFor(t, b)).today.album.title).toBe('In Rainbows');
  });

  it('refuses a cadence or day that isn’t one', async () => {
    const { t, a, g } = await pair('daily');
    expect((await t.call('PATCH', `/groups/${g}/settings`, a.session, { cadence: 'hourly' })).status).toBe(400);
    expect((await t.call('PATCH', `/groups/${g}/settings`, a.session, { weeklyDay: 7 })).status).toBe(400);
  });
});

describe('saying whether an album went out', () => {
  it('says not yet when queueing it sent someone else’s whose turn it was', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Friends', [ana, ben, cy]);
    t.clock.set('2026-12-01T03:00:00Z');
    await t.call('POST', '/recs', ben.session, { groupId: g, albumId: await t.album('1000'), toUserId: ana.id });
    t.clock.set('2026-12-01T13:00:00Z');
    const r = await t.call('POST', '/recs', cy.session, { groupId: g, albumId: await t.album('1001'), toUserId: ana.id });
    expect(r.body.deliveredNow).toBe(false);
    expect((await todayFor(t, ana)).today.from.name).toBe('Ben');
  });
});

describe('pausing an album club', () => {
  it('sends nothing while paused, keeps the queue, and picks up where it left off', async () => {
    const { t, g, ana, ben, cy } = await club();
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await t.call('PATCH', `/groups/${g}/settings`, ana.session, { paused: true })).body.paused).toBe(true);
    expect((await todayFor(t, cy)).today).toBeNull();
    expect((await todayFor(t, cy)).group.paused).toBe(true);
    t.clock.set('2026-12-02T13:00:00Z');
    expect((await todayFor(t, cy)).today).toBeNull();
    expect((await t.call('PATCH', `/groups/${g}/settings`, ana.session, { paused: false })).body.paused).toBe(false);
    // Ben's turn hadn't passed, so his first pick is still the one that goes out.
    expect((await todayFor(t, cy)).today.album.title).toBe('In Rainbows');
    expect((await todayFor(t, ben)).myPick.album.title).toBe('In Rainbows');
    expect((await todayFor(t, ben)).myPick.album.links).toBeDefined();
  });

  it('is for admins only, and only for a club', async () => {
    const { t, g, ana, ben } = await club();
    const refused = await t.call('PATCH', `/groups/${g}/settings`, ben.session, { paused: true });
    expect(refused.status).toBe(403);
    expect((await t.call('PATCH', `/groups/${g}/settings`, ana.session, { paused: 'yes' })).status).toBe(400);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { paused: true });
    // Leaving club mode lifts the pause, and a group that isn't a club can't be paused.
    expect((await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'each' })).body.paused).toBe(false);
    expect((await t.call('PATCH', `/groups/${g}/settings`, ana.session, { paused: true })).status).toBe(400);
  });
});

describe('an empty album club', () => {
  it('is open to anyone for the day, and their pick goes out right away', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Work', [ana, ben, cy]);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await todayFor(t, cy)).openToday).toBe(true);
    const r = await t.call('POST', '/recs', cy.session, { groupId: g, albumId: await t.album('1000') });
    expect(r.body.deliveredNow).toBe(true);
    const mine = await todayFor(t, cy);
    expect(mine.myPick.album.title).toBe('In Rainbows');
    expect(mine.openToday).toBe(false);
    expect((await todayFor(t, ana)).today.album.title).toBe('In Rainbows');
  });
});

describe('a pick lined up for one person before everyone got the same one', () => {
  /** Ana's private pick for Ben, lined up while everyone got their own, and the club then switched. */
  async function switched(others = ['Cy']) {
    const t = setup();
    const ana = await t.person('Ana'), ben = await t.person('Ben');
    const rest = [];
    for (const name of others) rest.push(await t.person(name));
    const g = await t.group('Work', [ana, ben, ...rest]);
    t.clock.set('2026-12-01T03:00:00Z');
    const rec = (await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000'), toUserId: ben.id, note: 'For you alone' })).body.id as string;
    expect((await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' })).status).toBe(200);
    return { t, g, ana, ben, cy: rest[0], rec };
  }
  const queue = async (t: ReturnType<typeof setup>, who: { session: string }) => (await t.call('GET', '/queue', who.session)).body as { id: string; held: boolean; to: { name: string } | null }[];

  it('goes to nobody, and waits in its sender\'s queue', async () => {
    const { t, ana, ben, cy, rec } = await switched();
    t.clock.set('2026-12-01T13:00:00Z');
    for (const p of [ana, ben, cy]) {
      const g = await todayFor(t, p);
      expect(g).toMatchObject({ today: null, waiting: [], myPick: null, myLinedUp: 0, openToday: true });
    }
    expect((await t.call('GET', `/recs/${rec}`, cy.session)).status).toBe(404);
    expect(await queue(t, ana)).toMatchObject([{ id: rec, held: true, to: { name: 'Ben' } }]);
    expect((await t.call('GET', `/recs/${rec}`, ana.session)).body).toMatchObject({ held: true, club: false, to: { name: 'Ben' } });
  });

  it('lets a pick for everyone go out ahead of it', async () => {
    const { t, g, ana, ben, cy, rec } = await switched();
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1001') });
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await todayFor(t, cy)).today.wrapped).not.toBeNull();
    expect((await todayFor(t, ana)).myPick.album.title).toBe('Blue');
    expect((await todayFor(t, ben)).today).not.toBeNull();
    expect((await queue(t, ana)).map((r) => r.id)).toEqual([rec]);
  });

  it('goes to everyone once its sender says so, that day when nothing else is going out', async () => {
    const { t, ana, ben, cy, rec } = await switched();
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await t.call('PATCH', `/recs/${rec}`, cy.session, { toUserId: null })).status).toBe(404);
    expect((await t.call('PATCH', `/recs/${rec}`, ana.session, { toUserId: null })).body).toEqual({ ok: true, deliveredNow: true });
    expect((await todayFor(t, cy)).today.recId).toBe(rec);
    expect((await todayFor(t, ben)).today.recId).toBe(rec);
    expect(await queue(t, ana)).toEqual([]);
  });

  it('goes to the person it was for when the club goes back to everyone getting their own', async () => {
    const { t, g, ana, ben, cy, rec } = await switched();
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'each' });
    expect((await queue(t, ana))[0].held).toBe(false);
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await todayFor(t, cy)).today).toBeNull();
    expect((await todayFor(t, ben)).today.recId).toBe(rec);
  });

  it('is not held in a club of two, where it goes to the same person either way', async () => {
    const { t, ana, ben, rec } = await switched([]);
    expect((await queue(t, ana))[0].held).toBe(false);
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await todayFor(t, ben)).today.recId).toBe(rec);
  });

  it('stays with its person when someone joins on the day it was chosen', async () => {
    const { t, g, ana, ben, rec } = await switched([]);
    t.clock.set('2026-12-01T13:00:00Z');
    expect((await todayFor(t, ben)).today.recId).toBe(rec);
    const eve = await t.person('Eve');
    const { inviteCode } = (await t.call('GET', '/groups', ana.session)).body.find((x: { id: string }) => x.id === g);
    expect((await t.call('POST', `/invites/${inviteCode}/join`, eve.session)).status).toBeLessThan(300);
    expect((await todayFor(t, eve)).today).toBeNull();
  });

  it('can be replaced when the queue is full, and says where it is when the same album is picked again', async () => {
    const { t, g, ana, rec } = await switched();
    const again = await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') });
    expect(again.body.error).toBe('You already picked this album for one person. Send it to everyone from your queue.');
    const swap = await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1001'), replaces: rec });
    expect(swap.body.replaced).toBe(true);
    expect(await queue(t, ana)).toMatchObject([{ id: swap.body.id, held: false, to: null }]);
  });
});
