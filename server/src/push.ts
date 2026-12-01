/**
 * Notifications on iPhone go through Expo's push service, which forwards them to Apple. The app
 * registers its Expo push token after sign-in (POST /push-tokens); a token Expo reports as no longer
 * registered is deleted.
 */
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
