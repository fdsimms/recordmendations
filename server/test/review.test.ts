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

  it('is off unless it is set up', async () => {
    const t = setup();
    expect((await signIn(t)).status).toBe(400);
  });
});
