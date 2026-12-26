import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResendMailer, sendLater } from '../src/mail.ts';
import { setup } from './helpers.ts';

describe('sending through Resend', () => {
  /** Resend as its docs describe it: `perSecond` requests a second, the rest refused with how many seconds to wait. */
  function resend(perSecond: number, answer: (attempt: number) => Response | Error | null = () => null) {
    vi.useFakeTimers({ now: new Date(2026, 11, 25, 9) });
    const taken: number[] = [];
    const got: string[] = [];
    const keys: (string | null)[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      const special = answer(keys.push(new Headers(init.headers).get('Idempotency-Key')));
      if (special instanceof Error) throw special;
      if (special) return special;
      if (taken.filter((t) => t > Date.now() - 1000).length >= perSecond) return new Response('Too many requests', { status: 429, headers: { 'retry-after': '1' } });
      taken.push(Date.now());
      got.push((JSON.parse(String(init.body)) as { to: string[] }).to[0]);
      return new Response('{}', { status: 200 });
    });
    return { got, keys, mailer: new ResendMailer('re_test', 'Recordmendations <hello@example.com>') };
  }
  const to = (i: number) => ({ to: `p${i}@example.com`, subject: "Today's album", text: 'Hi' });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('reaches everyone when many go out at once', async () => {
    const failed = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    for (const perSecond of [10, 2]) {
      const r = resend(perSecond);
      for (let i = 0; i < 24; i++) sendLater(r.mailer, 'drop', to(i));
      await vi.advanceTimersByTimeAsync(60_000);
      expect(new Set(r.got).size, `${perSecond} a second`).toBe(24);
    }
    expect(failed).not.toHaveBeenCalled();
  });

  it("tries again when there's no answer or Resend has a problem, with a key that keeps it to one copy", async () => {
    const r = resend(10, (n) => (n === 1 ? new TypeError('fetch failed') : n === 2 ? new Response('oops', { status: 503 }) : null));
    const sent = r.mailer.send(to(1));
    await vi.advanceTimersByTimeAsync(30_000);
    await sent;
    expect(r.keys).toHaveLength(3);
    expect(r.keys[0]).toBeTruthy();
    expect(new Set(r.keys).size).toBe(1);
  });

  it("gives up at once on an email Resend won't take, or a wait nobody would sit through", async () => {
    for (const answer of [new Response('bad address', { status: 422 }), new Response('daily limit', { status: 429, headers: { 'retry-after': '3600' } })]) {
      const r = resend(10, () => answer);
      const sent = r.mailer.send(to(1)).then(() => 'sent', (e: Error) => e.message);
      await vi.advanceTimersByTimeAsync(100);
      expect(await sent).toContain(`Resend answered ${answer.status}`);
      expect(r.keys).toHaveLength(1);
    }
  });
});

describe('an email nobody is waiting for', () => {
  it("doesn't keep the person who sent an album, or reported one, waiting", async () => {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben');
    await t.call('PATCH', '/me', b.session, { emailDrops: true });
    const g = await t.group('Us', [a, b]);
    const albumId = await t.album('1000');
    const asked: string[] = [];
    // One that's never answered: a request that waits for it never finishes.
    t.ctx.mailer = { send: (email) => (asked.push(email.to), new Promise(() => undefined)) };
    const sent = await t.call('POST', '/recs', a.session, { groupId: g, albumId, toUserId: b.id });
    expect(sent.body.deliveredNow).toBe(true);
    expect((await t.call('POST', '/reports', b.session, { kind: 'person', id: a.id, reason: 'spam', groupId: g })).status).toBe(200);
    expect(asked).toEqual(['ben@example.com', 'reports@example.com']);
  });

  it('is logged when it fails', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const problem = new Error('no answer');
    sendLater({ send: () => Promise.reject(problem) }, 'drop', { to: 'ben@example.com', subject: 'x', text: 'x' });
    await vi.waitFor(() => expect(logged).toHaveBeenCalledWith('drop email failed', problem));
    logged.mockRestore();
  });
});
