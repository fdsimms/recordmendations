import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { StatusView, TodayView } from '../../shared/types.ts';
import { WRAP_NAMES, WRAPS } from '../../shared/wrap.ts';
import { setup } from './helpers.ts';

/** Ana sends Ben an album, which has reached him today. Neither has touched the wrapping settings. */
async function sent(body: object = {}) {
  const t = setup();
  const a = await t.person('Ana');
  const b = await t.person('Ben');
  await t.call('PATCH', '/me', b.session, { emailDrops: true });
  const g = await t.group('Us', [a, b]);
  const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), toUserId: b.id, note: 'Loud', ...body })).body.id as string;
  const today = async () => ((await t.call('GET', '/today', b.session)).body as TodayView).groups[0].today!;
  const open = async () => t.call('POST', `/deliveries/${(await today()).id}/open`, b.session);
  return { t, a, b, g, rec, today, open };
}

const NAMES_IT = /In Rainbows|Radiohead|img\.example|1000/;

describe('a wrapped pick', () => {
  it('arrives in what its sender chose, and stays open once opened', async () => {
    const { today, open } = await sent({ wrap: 'mailer' });
    expect((await today()).wrapped).toBe('mailer');
    expect((await open()).status).toBe(200);
    expect((await today()).wrapped).toBeNull();
  });

  it('comes in wrapping paper when the sender did not say, and refuses anything else', async () => {
    const { t, a, g, today } = await sent();
    expect((await today()).wrapped).toBe('paper');
    const res = await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1001'), wrap: 'foil' });
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Pick wrapping paper or a record mailer.');
  });

  it('is announced without saying what it is', async () => {
    const { t } = await sent();
    const push = t.pusher.sent.find((p) => p.to.includes('Ben'))!;
    expect(push).toMatchObject({ title: "Today's album from Ana", body: '"Loud"' });
    const mail = t.mailer.sent.find((m) => m.to === 'ben@example.com' && m.subject.startsWith("Today's album"))!;
    expect(mail.subject).toBe("Today's album from Ana is here");
    expect(mail.text).toContain('Ana picked an album for you today.');
    expect(mail.text).toContain("It's wrapped.");
    for (const said of [JSON.stringify(push), mail.subject, mail.text, mail.html!]) expect(said).not.toMatch(NAMES_IT);
  });

  it("isn't named on the shelf, a profile, the club's page, the New list or a comment's notification until it's opened", async () => {
    const { t, a, b, g, rec, open } = await sent();
    const before = t.pusher.sent.length;
    await t.call('POST', `/recs/${rec}/comments`, a.session, { body: 'Radiohead at their best' });
    expect(t.pusher.sent.slice(before)).toMatchObject([{ title: "Ana commented on an album you haven't opened", body: 'Open it to see what they said.' }]);
    const places = async () => [
      (await t.call('GET', '/history', b.session)).body,
      (await t.call('GET', `/people/${a.id}/profile`, b.session)).body,
      (await t.call('GET', `/groups/${g}/profile`, b.session)).body,
      (await t.call('GET', '/today', b.session)).body.activity,
    ];
    for (const place of await places()) expect(JSON.stringify(place)).not.toMatch(NAMES_IT);
    // Ana knows what she sent.
    expect(JSON.stringify((await t.call('GET', '/history', a.session)).body)).toMatch(NAMES_IT);
    await open();
    const [shelf, profile, , activity] = await places();
    for (const place of [shelf, profile, activity]) expect(JSON.stringify(place)).toMatch(NAMES_IT);
  });

  it("isn't named to another app, which gets words that read right around the sender's name", async () => {
    const { t, b, open } = await sent();
    const key = (await t.call('POST', '/me/status-key', b.session)).body.key as string;
    const status = async () => ((await t.call('GET', '/status', key)).body as StatusView).groups[0].today!;
    expect(await status()).toEqual({ kind: 'album', title: 'An album wrapped', artist: 'Ana', from: 'Ana', url: '', done: false });
    await open();
    expect((await status()).title).toBe('In Rainbows');
  });

  it('counts as opened once they listen to it, rate it or read its page, as an older app would', async () => {
    for (const act of ['listen', 'rate', 'read'] as const) {
      const { t, b, rec, today } = await sent();
      const { id } = await today();
      if (act === 'read') await t.call('POST', `/recs/${rec}/read`, b.session);
      else await t.call('PATCH', `/deliveries/${id}`, b.session, act === 'listen' ? { listened: true } : { rating: 4 });
      expect((await today()).wrapped).toBeNull();
    }
  });

  it('can only be opened by whoever it was sent to', async () => {
    const { t, a, today } = await sent();
    const { id } = await today();
    expect((await t.call('POST', `/deliveries/${id}/open`, a.session)).status).toBe(404);
    expect((await today()).wrapped).toBe('paper');
  });

  it('stays wrapped for the others in the club when one opens it', async () => {
    const t = setup();
    const [ana, ben, cy] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
    const g = await t.group('Work', [ana, ben, cy]);
    await t.call('PATCH', `/groups/${g}/settings`, ana.session, { mode: 'club' });
    await t.call('POST', '/recs', ana.session, { groupId: g, albumId: await t.album('1000'), wrap: 'mailer' });
    const wrapped = async (who: { session: string }) => (await t.call('GET', '/today', who.session)).body.groups[0].today;
    await t.call('POST', `/deliveries/${(await wrapped(ben)).id}/open`, ben.session);
    expect((await wrapped(ben)).wrapped).toBeNull();
    expect((await wrapped(cy)).wrapped).toBe('mailer');
  });
});

describe('the wrapping its sender chose', () => {
  it('can be changed by them, for whoever has not opened it', async () => {
    const { t, a, b, rec, today } = await sent();
    expect((await t.call('GET', `/recs/${rec}`, a.session)).body.wrap).toBe('paper');
    expect((await t.call('PATCH', `/recs/${rec}`, a.session, { wrap: 'mailer' })).status).toBe(200);
    expect((await today()).wrapped).toBe('mailer');
    expect((await t.call('PATCH', `/recs/${rec}`, a.session, { wrap: 'foil' })).status).toBe(400);
    expect((await t.call('PATCH', `/recs/${rec}`, b.session, { wrap: 'paper' })).status).toBe(404);
  });
});

describe('the share sheet', () => {
  it('offers the same wrapping as the app, by the same names (it is Swift, so it has its own list)', () => {
    const swift = readFileSync(new URL('../../targets/share/ShareViewController.swift', import.meta.url), 'utf8');
    const line = swift.split('\n').find((l) => l.includes('static let wraps = '))!;
    expect([...line.matchAll(/id: "(\w+)", name: "([^"]+)"/g)].map((m) => [m[1], m[2]])).toEqual(WRAPS.map((w) => [w, WRAP_NAMES[w]]));
  });
});

describe('turning wrapping off', () => {
  it('opens what is still wrapped, and what comes next arrives open and named', async () => {
    const { t, a, b, g, today } = await sent();
    expect((await t.call('GET', '/me', b.session)).body.wrapPicks).toBe(true);
    expect((await t.call('PATCH', '/me', b.session, { wrapPicks: false })).body.wrapPicks).toBe(false);
    expect((await today()).wrapped).toBeNull();
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1001'), toUserId: b.id });
    await t.listen(b);
    t.clock.advanceHours(24);
    await t.call('GET', '/today', a.session);
    const { deliverAllDue, announce } = await import('../src/drops.ts');
    await announce(t.ctx, deliverAllDue(t.db, t.clock.now()));
    expect(t.pusher.sent.filter((p) => p.to.includes('Ben')).at(-1)!.body).toBe('Blue by Joni Mitchell');
    // Turning it back on wraps only what arrives from then on.
    await t.call('PATCH', '/me', b.session, { wrapPicks: true });
    expect((await today()).wrapped).toBeNull();
  });
});
