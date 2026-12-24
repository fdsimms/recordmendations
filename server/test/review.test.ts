import { describe, expect, it } from 'vitest';
import { setup } from './helpers.ts';

const review = { email: 'reviewer@example.com', code: '424242' };

async function signIn(t: ReturnType<typeof setup>, code = review.code, email = review.email) {
  await t.call('POST', '/auth/code', undefined, { email });
  return t.call('POST', '/auth/verify', undefined, { email, code, timeZone: 'America/New_York' });
}

describe('the App Review account', () => {
  it('signs in with its fixed code, with no email sent', async () => {
    const t = setup({ signups: { inviteOnly: true, allowed: [] }, review });
    const r = await signIn(t);
    expect(r.status).toBe(200);
    expect(r.body.session).toBeTruthy();
    expect(t.mailer.sent).toEqual([]);
  });

  it('comes with a group to look at: an album today, one from yesterday, reviews, comments', async () => {
    const t = setup({ review });
    const { session } = (await signIn(t)).body;
    const today = (await t.call('GET', '/today', session)).body;
    expect(today.groups).toHaveLength(1);
    expect(today.groups[0].group.name).toBe('Demo club');
    expect(today.groups[0].members.map((m: any) => m.name).sort()).toEqual(['App Review', 'Maya', 'Theo']);
    expect(today.groups[0].today.album.title).toBe('Kind of Blue');
    expect(today.backlog.map((d: any) => d.album.title)).toEqual(['Rumours']);
    const rec = (await t.call('GET', `/recs/${today.backlog[0].recId}`, session)).body;
    expect(rec.comments.map((c: any) => c.name).sort()).toEqual(['Maya', 'Theo']);
    // Others' reviews are visible once the reviewer has rated it (they haven't yet, so they wait).
    expect(rec.hiddenReviews).toBe(0);
  });

  it('is whole again after the account is deleted, and never doubles the group', async () => {
    const t = setup({ review });
    await signIn(t);
    const { session } = (await signIn(t)).body;
    expect((await t.call('GET', '/groups', session)).body).toHaveLength(1);
    await t.call('DELETE', '/me', session);
    const again = (await signIn(t)).body.session;
    const groups = (await t.call('GET', '/groups', again)).body;
    expect(groups).toHaveLength(1);
    expect(groups[0].members.map((m: any) => m.name).sort()).toEqual(['App Review', 'Maya', 'Theo']);
    expect((await t.call('GET', '/today', again)).body.groups[0].today.album.title).toBe('Kind of Blue');
    expect(t.db.prepare("SELECT COUNT(*) AS n FROM groups WHERE name = 'Demo club'").get()).toEqual({ n: 1 });
  });

  it('opens nothing but that one account, and only with its code', async () => {
    const t = setup({ review });
    expect((await signIn(t, '000000')).status).toBe(400);
    // Anyone else's email with the review code is just an ordinary sign-in: it needs the email's own code.
    const other = await signIn(t, review.code, 'someone@example.com');
    expect(other.status).toBe(400);
    expect(t.mailer.sent.at(-1)?.to).toBe('someone@example.com');
  });

  it('stops taking guesses at its code for an hour after ten wrong ones', async () => {
    const t = setup({ review });
    for (let i = 0; i < 10; i++) expect((await signIn(t, String(100000 + i))).status).toBe(400);
    expect((await signIn(t)).status).toBe(429);
    t.clock.advanceHours(1.1);
    expect((await signIn(t)).status).toBe(200);
  });

  it("counts wrong codes for each caller, so nobody uses up the reviewer's tries", async () => {
    const t = setup({ review, onFly: true });
    const verify = (code: string, fly: string) => t.call('POST', '/auth/verify', undefined, { email: review.email, code }, { fly });
    for (let i = 0; i < 10; i++) expect((await verify('000000', '198.51.100.1')).status).toBe(400);
    expect((await verify(review.code, '198.51.100.1')).status).toBe(429);
    expect((await verify(review.code, '203.0.113.7')).status).toBe(200);
    // Ten more later that day, and that's all until tomorrow.
    t.clock.advanceHours(1.1);
    for (let i = 0; i < 10; i++) expect((await verify('000000', '198.51.100.1')).status).toBe(400);
    t.clock.advanceHours(1.1);
    expect((await verify('000000', '198.51.100.1')).status).toBe(429);
  });

  it('gives each caller fewer tries once there have been many wrong codes, and still takes the right one', async () => {
    const t = setup({ review, onFly: true });
    const verify = (code: string, fly: string) => t.call('POST', '/auth/verify', undefined, { email: review.email, code }, { fly });
    for (let i = 0; i < 30; i++) expect((await verify('000000', `198.51.100.${i % 5}`)).status).toBe(400);
    // The reviewer mistypes it twice, then gets it right.
    for (let i = 0; i < 2; i++) expect((await verify('000000', '203.0.113.7')).status).toBe(400);
    expect((await verify(review.code, '203.0.113.7')).status).toBe(200);
    for (let i = 0; i < 3; i++) expect((await verify('000000', '203.0.113.8')).status).toBe(400);
    expect((await verify('000000', '203.0.113.8')).status).toBe(429);
    for (let i = 0; i < 200; i++) await verify('000000', `192.0.2.${i}`);
    expect((await verify(review.code, '203.0.113.9')).status).toBe(200);
  });

  it("doesn't let new people sign up through its clubs, set up or not", async () => {
    const t = setup({ signups: { inviteOnly: true, allowed: ['ana@example.com'] }, review });
    const { session } = (await signIn(t)).body;
    const own = (await t.call('POST', '/groups', session, { name: 'Mine' })).body;
    const demo = (await t.call('GET', '/groups', session)).body.find((g: any) => g.name === 'Demo club');
    const ask = (invite: string) => t.call('POST', '/auth/code', undefined, { email: 'new@example.com', invite });
    for (const g of [own, demo]) {
      const refused = await ask(g.inviteCode);
      expect(refused.status).toBe(403);
      expect(refused.body.error).toMatch(/invite-only/);
    }
    t.ctx.review = null;
    expect((await ask(own.inviteCode)).status).toBe(403);
    // Someone who has an account can still join it, and a real person's club still works.
    const ana = await t.person('Ana');
    expect((await t.call('POST', `/invites/${own.inviteCode}/join`, ana.session)).status).toBe(200);
    const g = (await t.call('POST', '/groups', ana.session, { name: 'Us' })).body;
    expect((await ask(g.inviteCode)).status).toBe(200);
  });

  it('is off unless it is set up', async () => {
    const t = setup();
    expect((await signIn(t)).status).toBe(400);
  });
});
