import { describe, expect, it } from 'vitest';
import { sendNudges } from '../src/nudges.ts';
import { setup } from './helpers.ts';

const nudgesFor = (t: ReturnType<typeof setup>, name: string) => t.pusher.sent.filter((p) => p.to.includes(name) && !p.title.startsWith("Today's"));

describe('the evening-before reminder', () => {
  async function pair() {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    const g = await t.group('Us', [a, b]);
    return { t, a, b, g };
  }

  it('reminds someone at 7 PM that tomorrow is theirs to pick, once', async () => {
    const { t, g } = await pair();
    t.clock.set('2026-12-01T23:30:00Z'); // 6:30 PM in New York: not yet
    await sendNudges(t.ctx, t.clock.now());
    expect(nudgesFor(t, 'Ana')).toEqual([]);
    t.clock.set('2026-12-02T00:05:00Z'); // 7:05 PM
    await sendNudges(t.ctx, t.clock.now());
    await sendNudges(t.ctx, t.clock.now());
    expect(nudgesFor(t, 'Ana')).toEqual([
      { to: 'ExponentPushToken[Ana]', title: "Ben's album tomorrow is up to you", body: 'You have nothing lined up for Ben yet.', data: { path: `/send?groupId=${g}` } },
    ]);
  });

  it("leaves someone alone who has something lined up, or who turned it off", async () => {
    const { t, a, b, g } = await pair();
    t.clock.set('2026-12-01T03:00:00Z');
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id });
    await t.call('PATCH', '/me', b.session, { nudges: false });
    t.clock.set('2026-12-02T00:05:00Z');
    await sendNudges(t.ctx, t.clock.now());
    expect(nudgesFor(t, 'Ana')).toEqual([]);
    expect(nudgesFor(t, 'Ben')).toEqual([]);
  });

  it('waits for the evening before an album day', async () => {
    const { t, a, g } = await pair();
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { cadence: 'weekdays' });
    t.clock.set('2026-12-05T00:05:00Z'); // Friday 7:05 PM: Saturday has no album
    await sendNudges(t.ctx, t.clock.now());
    expect(nudgesFor(t, 'Ana')).toEqual([]);
    t.clock.set('2026-12-08T00:05:00Z'); // Sunday 7:05 PM: Monday does
    await sendNudges(t.ctx, t.clock.now());
    expect(nudgesFor(t, 'Ana')).toHaveLength(1);
  });

  it('emails someone who gets emails', async () => {
    const { t, a } = await pair();
    await t.call('PATCH', '/me', a.session, { emailDrops: true });
    t.clock.set('2026-12-02T00:05:00Z');
    await sendNudges(t.ctx, t.clock.now());
    const mail = t.mailer.sent.find((m) => m.to === 'ana@example.com' && m.subject === "Ben's album tomorrow is up to you");
    expect(mail?.text).toContain('Pick one: https://app.example/send?groupId=');
  });

  it("in an album club, reminds only the member whose turn it is", async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Work', [ana, ben, cy]);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club', shares: ['albums', 'episodes'] });
    // Ana's pick went out today, so tomorrow it's Ben's turn (he joined before Cy).
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000') });
    t.clock.set('2026-12-02T00:05:00Z');
    await sendNudges(t.ctx, t.clock.now());
    expect(nudgesFor(t, 'Ben').map((p) => [p.title, p.body])).toEqual([['Your turn in Work tomorrow', 'Line up a pick tonight, or the turn passes to the next person.']]);
    expect(nudgesFor(t, 'Ana')).toEqual([]);
    expect(nudgesFor(t, 'Cy')).toEqual([]);
  });

  it('reminds someone whose only pick was for one person, and says so', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Work', [ana, ben, cy]);
    t.clock.set('2026-12-01T03:00:00Z');
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000'), toUserId: ben.id });
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
    t.clock.set('2026-12-02T00:05:00Z');
    await sendNudges(t.ctx, t.clock.now());
    expect(nudgesFor(t, 'Ana').map((p) => p.body)).toEqual(['What you have lined up was for one person. Send it to everyone or line up another tonight, or the turn passes to the next person.']);
  });

  it('stays quiet in a bigger group where everyone gets their own', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    await t.group('Friends', [ana, ben, cy]);
    t.clock.set('2026-12-02T00:05:00Z');
    await sendNudges(t.ctx, t.clock.now());
    expect(t.pusher.sent).toEqual([]);
  });
});
