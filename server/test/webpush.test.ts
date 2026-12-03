import { createECDH, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LogPusher, RoutingPusher, WEB_PREFIX, parseWebToken, type PushMessage } from '../src/push.ts';
import { setup } from './helpers.ts';

function subscription(endpoint = 'https://fcm.googleapis.com/fcm/send/abc') {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return { endpoint, keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
}
const token = (sub: object) => WEB_PREFIX + JSON.stringify(sub);
const msg = (to: string): PushMessage => ({ to, title: 'Today', body: 'Album', data: { path: '/' } });

describe('browser subscriptions', () => {
  it('accepts one from each browser vendor', () => {
    for (const endpoint of ['https://fcm.googleapis.com/fcm/send/a', 'https://updates.push.services.mozilla.com/wpush/v2/a', 'https://web.push.apple.com/a', 'https://wns2-par02p.notify.windows.com/w/a']) {
      expect(parseWebToken(token(subscription(endpoint)))).not.toBeNull();
    }
  });

  it('refuses an address that is not a browser push service, so the server cannot be aimed elsewhere', () => {
    for (const endpoint of ['http://fcm.googleapis.com/fcm/send/a', 'https://example.com/push', 'https://fcm.googleapis.com.evil.test/a', 'https://localhost/a', 'https://fcm.googleapis.com:8443/a', 'not a url']) {
      expect(parseWebToken(token(subscription(endpoint)))).toBeNull();
    }
  });

  it('refuses keys of the wrong size or shape', () => {
    const good = subscription();
    expect(parseWebToken(token({ ...good, keys: { ...good.keys, auth: 'AAAA' } }))).toBeNull();
    expect(parseWebToken(token({ ...good, keys: { p256dh: 'AAAA', auth: good.keys.auth } }))).toBeNull();
    expect(parseWebToken(token({ endpoint: good.endpoint }))).toBeNull();
    expect(parseWebToken(WEB_PREFIX + '{not json')).toBeNull();
  });

  it('is registered through /push-tokens, and a bad one is refused', async () => {
    const t = setup();
    const ana = await t.person('Ana');
    const sub = token(subscription());
    expect((await t.call('POST', '/push-tokens', ana.session, { token: sub })).status).toBe(200);
    expect(t.db.prepare('SELECT user_id FROM push_tokens WHERE token = ?').get(sub)).toBeTruthy();
    const bad = await t.call('POST', '/push-tokens', ana.session, { token: token(subscription('https://example.com/x')) });
    expect(bad.status).toBe(400);
  });

  it('is handed the public key, or null when browser notifications are not set up', async () => {
    const t = setup();
    const ana = await t.person('Ana');
    expect((await t.call('GET', '/push/web-key', ana.session)).body).toEqual({ key: null });
    t.ctx.vapidPublicKey = 'BKey';
    expect((await t.call('GET', '/push/web-key', ana.session)).body).toEqual({ key: 'BKey' });
  });
});

describe('RoutingPusher', () => {
  it('sends browsers through the web pusher and phones through Expo, and reports every dead token', async () => {
    const expo = new LogPusher(true);
    const web = new LogPusher(true);
    const phone = 'ExponentPushToken[ana]';
    const browser = token(subscription());
    const { deadTokens } = await new RoutingPusher(expo, web).send([msg(phone), msg(browser)]);
    expect(expo.sent.map((m) => m.to)).toEqual([phone]);
    expect(web.sent.map((m) => m.to)).toEqual([browser]);
    expect(deadTokens).toEqual([]);
  });

  it('skips browsers without failing when web notifications are not set up', async () => {
    const expo = new LogPusher(true);
    await new RoutingPusher(expo, null).send([msg('ExponentPushToken[ana]'), msg(token(subscription()))]);
    expect(expo.sent).toHaveLength(1);
  });

  it('still reports a dead browser when Expo fails', async () => {
    const failing = { send: async () => Promise.reject(new Error('down')) };
    const dead = token(subscription());
    const web = { send: async () => ({ deadTokens: [dead] }) };
    const origError = console.error;
    console.error = () => {};
    try {
      expect(await new RoutingPusher(failing, web).send([msg('ExponentPushToken[ana]'), msg(dead)])).toEqual({ deadTokens: [dead] });
    } finally {
      console.error = origError;
    }
  });
});
