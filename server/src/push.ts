/**
 * Notifications on iPhone go through Expo's push service, which forwards them to Apple. The app
 * registers its Expo push token after sign-in (POST /push-tokens); a token Expo reports as no longer
 * registered is deleted. The web app registers a browser subscription the same way, stored as
 * `web:` plus the subscription's JSON, and `RoutingPusher` sends each kind through its own service.
 */
import { sendNotification } from 'web-push';
import type { DB } from './db.ts';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  /** Where tapping it goes, read by the app (`data.path`). */
  data: { path: string };
}

export interface Pusher {
  send(messages: PushMessage[]): Promise<{ deadTokens: string[] }>;
}

export class ExpoPusher implements Pusher {
  accessToken: string | undefined;
  constructor(accessToken?: string) {
    this.accessToken = accessToken;
  }
  async send(messages: PushMessage[]) {
    const deadTokens: string[] = [];
    for (let i = 0; i < messages.length; i += 100) {
      const batch = messages.slice(i, i + 100);
      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(this.accessToken ? { Authorization: `Bearer ${this.accessToken}` } : {}),
        },
        body: JSON.stringify(batch.map((m) => ({ ...m, sound: 'default' }))),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) throw new Error(`Expo push answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const body = (await res.json()) as { data?: { status: string; details?: { error?: string } }[] };
      body.data?.forEach((ticket, j) => {
        if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') deadTokens.push(batch[j].to);
      });
    }
    return { deadTokens };
  }
}

export const WEB_PREFIX = 'web:';
export const isWebToken = (token: string) => token.startsWith(WEB_PREFIX);

export interface WebSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

/**
 * The browsers' push services. A subscription's address is whatever the browser reported, and the
 * server posts to it, so only these are accepted: anything else would let a signed-in person aim the
 * server at an address of their choosing.
 */
const PUSH_HOSTS = ['fcm.googleapis.com', '.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];

const base64urlLength = (s: unknown) => (typeof s === 'string' && /^[A-Za-z0-9_-]+$/.test(s) ? Buffer.from(s, 'base64url').length : -1);

/** The subscription inside a `web:` token, or null when it isn't a well-formed one from a known push service. */
export function parseWebToken(token: string): WebSubscription | null {
  if (!isWebToken(token) || token.length > 2000) return null;
  try {
    const sub = JSON.parse(token.slice(WEB_PREFIX.length)) as Partial<WebSubscription>;
    const url = new URL(String(sub.endpoint));
    if (url.protocol !== 'https:' || url.port) return null;
    if (!PUSH_HOSTS.some((h) => (h.startsWith('.') ? url.hostname.endsWith(h) : url.hostname === h))) return null;
    // A P-256 public key is 65 bytes and the auth secret 16 (RFC 8291).
    if (base64urlLength(sub.keys?.p256dh) !== 65 || base64urlLength(sub.keys?.auth) !== 16) return null;
    return { endpoint: url.href, keys: { p256dh: sub.keys!.p256dh, auth: sub.keys!.auth } };
  } catch {
    return null;
  }
}

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  /** A mailto: or https: address the push services can reach the sender at. */
  subject: string;
}

/** Sends to browsers (Web Push). A subscription its service says is gone (404 or 410) is dead. */
export class WebPusher implements Pusher {
  vapid: VapidKeys;
  constructor(vapid: VapidKeys) {
    this.vapid = vapid;
  }
  async send(messages: PushMessage[]) {
    const deadTokens: string[] = [];
    await Promise.all(
      messages.map(async (m) => {
        const sub = parseWebToken(m.to);
        if (!sub) {
          deadTokens.push(m.to);
          return;
        }
        try {
          const payload = JSON.stringify({ title: m.title, body: m.body, path: m.data.path });
          await sendNotification(sub, payload, { vapidDetails: this.vapid, TTL: 12 * 3600, timeout: 10_000 });
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) deadTokens.push(m.to);
          else console.error('web push failed', status ?? e);
        }
      }),
    );
    return { deadTokens };
  }
}

/** Sends each token through its own service: browsers through `web` (when it's set up), everything else through `expo`. */
export class RoutingPusher implements Pusher {
  expo: Pusher;
  web: Pusher | null;
  constructor(expo: Pusher, web: Pusher | null) {
    this.expo = expo;
    this.web = web;
  }
  async send(messages: PushMessage[]) {
    const forWeb = messages.filter((m) => isWebToken(m.to));
    const forExpo = messages.filter((m) => !isWebToken(m.to));
    const results = await Promise.allSettled([forExpo.length ? this.expo.send(forExpo) : { deadTokens: [] }, this.web && forWeb.length ? this.web.send(forWeb) : { deadTokens: [] }]);
    const deadTokens = results.flatMap((r) => (r.status === 'fulfilled' ? r.value.deadTokens : []));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    // The dead tokens are still reported when the other service failed, so they get cleaned up.
    if (failed && deadTokens.length === 0) throw failed.reason;
    if (failed) console.error('push failed', failed.reason);
    return { deadTokens };
  }
}

export class LogPusher implements Pusher {
  sent: PushMessage[] = [];
  quiet: boolean;
  constructor(quiet = false) {
    this.quiet = quiet;
  }
  async send(messages: PushMessage[]) {
    this.sent.push(...messages);
    if (!this.quiet) for (const m of messages) console.log(`push to ${m.to.slice(0, 24)}…: ${m.title} / ${m.body}`);
    return { deadTokens: [] };
  }
}

export function tokensFor(db: DB, userId: string): string[] {
  return (db.prepare('SELECT token FROM push_tokens WHERE user_id = ?').all(userId) as { token: string }[]).map((r) => r.token);
}

/** Sends one notification to each of a person's devices. Never throws: a failed push only logs. */
export async function pushTo(db: DB, pusher: Pusher, userId: string, msg: Omit<PushMessage, 'to'>) {
  const tokens = tokensFor(db, userId);
  if (tokens.length === 0) return;
  try {
    const { deadTokens } = await pusher.send(tokens.map((to) => ({ ...msg, to })));
    for (const t of deadTokens) db.prepare('DELETE FROM push_tokens WHERE token = ?').run(t);
  } catch (e) {
    console.error('push failed', e);
  }
}
