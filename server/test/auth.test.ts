import { describe, expect, it } from 'vitest';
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
    expect(groups[0]).toMatchObject({ id: g, createdBy: b.id });
    expect((await t.call('GET', '/me', a.session)).status).toBe(401);
  });
});
