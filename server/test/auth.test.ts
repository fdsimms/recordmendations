import { describe, expect, it } from 'vitest';
import { ONE_PASS_MS, took } from './took.ts';
import { normalizeEmail } from '../src/auth.ts';
import { setup } from './helpers.ts';

describe('signing in', () => {
  it('signs in with the emailed code and makes the account', async () => {
    const t = setup();
    await t.call('POST', '/auth/code', undefined, { email: 'New@Example.com ' });
    const mail = t.mailer.sent[0];
    expect(mail.to).toBe('new@example.com');
    const code = /code is (\d{6})/.exec(mail.text)![1];
    const wrong = await t.call('POST', '/auth/verify', undefined, { email: 'new@example.com', code: code === '000000' ? '111111' : '000000' });
    expect(wrong.status).toBe(400);
    const ok = await t.call('POST', '/auth/verify', undefined, { email: 'new@example.com', code, timeZone: 'Europe/Warsaw' });
    expect(ok.body.me).toMatchObject({ email: 'new@example.com', timeZone: 'Europe/Warsaw', needsSetup: true });
    expect((await t.call('GET', '/me', ok.body.session)).status).toBe(200);
    expect((await t.call('POST', '/auth/verify', undefined, { email: 'new@example.com', code })).status).toBe(400);
  });

  it('takes an email address of up to 200 characters, and answers a longer one quickly', () => {
    const address = (length: number) => '@example.com'.padStart(length, 'a');
    expect(normalizeEmail(address(200))).toHaveLength(200);
    expect(() => normalizeEmail(address(201))).toThrow("That email address doesn't look right.");
    expect(took(() => expect(() => normalizeEmail(`a@${'.a'.repeat(40_000)}@`)).toThrow())).toBeLessThan(ONE_PASS_MS);
  });

  it('signs in from the link in the email', async () => {
    const t = setup();
    await t.call('POST', '/auth/code', undefined, { email: 'a@example.com' });
    const token = /token=([^\s&]+)/.exec(t.mailer.sent[0].text)![1];
    const ok = await t.call('POST', '/auth/verify', undefined, { token: decodeURIComponent(token) });
    expect(ok.status).toBe(200);
  });

  it('expires codes and stops guessing', async () => {
    const t = setup();
    await t.call('POST', '/auth/code', undefined, { email: 'a@example.com' });
    const code = /code is (\d{6})/.exec(t.mailer.sent[0].text)![1];
    t.clock.advanceHours(1);
    expect((await t.call('POST', '/auth/verify', undefined, { email: 'a@example.com', code })).body.error).toMatch(/expired/);
    await t.call('POST', '/auth/code', undefined, { email: 'a@example.com' });
    const code2 = /code is (\d{6})/.exec(t.mailer.sent[1].text)![1];
    const bad = code2 === '123456' ? '654321' : '123456';
    for (let i = 0; i < 5; i++) await t.call('POST', '/auth/verify', undefined, { email: 'a@example.com', code: bad });
    expect((await t.call('POST', '/auth/verify', undefined, { email: 'a@example.com', code: code2 })).status).toBe(400);
  });

  it('keeps no email in the sign-in codes once the account is deleted or the hour is up', async () => {
    const t = setup();
    const emails = () => (t.db.prepare('SELECT email FROM login_codes').all() as { email: string }[]).map((r) => r.email);
    const ana = await t.person('Ana');
    await t.person('Ben');
    await t.call('DELETE', '/me', ana.session);
    expect(emails()).toEqual(['ben@example.com']);
    t.clock.advanceHours(2);
    await t.person('Cy');
    expect(emails()).toEqual(['cy@example.com']);
  });

  it('needs a session for everything else', async () => {
    const t = setup();
    expect((await t.call('GET', '/today')).status).toBe(401);
    expect((await t.call('GET', '/today', 'nonsense')).status).toBe(401);
  });

  it('deletes an account and hands its groups on', async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    const g = await t.group('Us', [a, b]);
    expect((await t.call('DELETE', '/me', a.session)).status).toBe(200);
    const groups = (await t.call('GET', '/groups', b.session)).body;
    expect(groups[0]).toMatchObject({ id: g, admins: [b.id] });
    expect((await t.call('GET', '/me', a.session)).status).toBe(401);
  });
});

describe('invite-only sign-up', () => {
  const inviteOnly = { inviteOnly: true, allowed: ['first@example.com'] };

  it('refuses a new email with no invite, and sends nothing', async () => {
    const t = setup({ signups: inviteOnly });
    const r = await t.call('POST', '/auth/code', undefined, { email: 'stranger@example.com' });
    expect(r.status).toBe(403);
    expect(r.body.error).toMatch(/invite-only/);
    expect(t.mailer.sent).toHaveLength(0);
    expect(t.db.prepare('SELECT COUNT(*) AS n FROM users').get()).toMatchObject({ n: 0 });
  });

  it('lets in the allowlist, then anyone with a live invite, and refuses an old one', async () => {
    const t = setup({ signups: inviteOnly });
    const first = await t.person('First');
    const g = (await t.call('POST', '/groups', first.session, { name: 'Us' })).body;
    expect((await t.call('POST', '/auth/code', undefined, { email: 'b@example.com', invite: 'nope' })).status).toBe(403);
    expect((await t.call('POST', '/auth/code', undefined, { email: 'b@example.com', invite: g.inviteCode.toLowerCase() })).status).toBe(200);
    // A whole pasted link works too, the same as joining.
    expect((await t.call('POST', '/auth/code', undefined, { email: 'c@example.com', invite: `https://app.example/join/${g.inviteCode}` })).status).toBe(200);
    await t.call('POST', `/groups/${g.id}/invite`, first.session);
    expect((await t.call('POST', '/auth/code', undefined, { email: 'd@example.com', invite: g.inviteCode })).status).toBe(403);
  });

  it('always lets an existing account sign in', async () => {
    const t = setup();
    await t.person('Old');
    t.ctx.signups.inviteOnly = true;
    expect((await t.call('POST', '/auth/code', undefined, { email: 'old@example.com' })).status).toBe(200);
  });
});
