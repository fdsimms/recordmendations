/**
 * How many sign-in codes are emailed: to one address, for one caller, from one invite, and to new
 * people altogether. Every code is an email from a plan shared with Wishy, and lands in someone's inbox.
 *
 * The numbers are set so that a club of 15 signing up in one house in one evening is never refused,
 * even if each of them asks for as many codes as one address may have (server/test/signInLimits.test.ts).
 *
 * Counted in memory, never written to disk: a restart forgives everyone, and nothing is held for
 * longer than a day.
 */
import { HttpError } from './errors.ts';

export const HOUR = 3600_000;
export const DAY = 24 * HOUR;

/** When each thing last happened, for the past day. */
export class RecentTimes {
  private times = new Map<string, number[]>();
  private sweptAt = 0;

  count(key: string, within: number, now: number): number {
    return (this.times.get(key) ?? []).filter((t) => t > now - within).length;
  }

  add(key: string, now: number) {
    if (now - this.sweptAt > HOUR) {
      this.sweptAt = now;
      for (const [k, times] of this.times) if (times[times.length - 1] <= now - DAY) this.times.delete(k);
    }
    this.times.set(key, [...(this.times.get(key) ?? []).filter((t) => t > now - DAY), now]);
  }
}

const TO_ADDRESS = 'Several codes were sent to this address already. Look for the newest one in your email, or try again later.';

/** The address without its `+tag`: ana+kids@ and ana@ are one inbox. Only for counting; each is its own account. */
export const mailbox = (email: string) => email.replace(/\+[^@]*(?=@)/, '');

export interface CodeRequest {
  email: string;
  /** Their network (clientAddress.ts). */
  caller: string;
  /** Nobody has signed in with this address yet. */
  isNew: boolean;
  /** The invite a new address came with. */
  invite: string | null;
}

/** Counts a code about to be sent, or refuses it with what to do instead. A refused one isn't counted. */
export function allowCode(recent: RecentTimes, r: CodeRequest, at: Date) {
  const now = at.getTime();
  const limits: { key: string; hour?: number; day: number; message: string }[] = [
    // One caller has half of what an address can be sent, so they can't use up the owner's own codes.
    { key: `to ${r.email} from ${r.caller}`, hour: 5, day: 10, message: TO_ADDRESS },
    { key: `to ${r.email}`, hour: 10, day: 30, message: TO_ADDRESS },
    { key: `from ${r.caller}`, hour: 100, day: 200, message: 'A lot of codes were sent to people on your network. Wait a while, then try again.' },
  ];
  if (r.isNew) {
    // More than one address gets, since a parent can sign the whole family up from one inbox.
    limits.push({ key: `inbox ${mailbox(r.email)}`, hour: 20, day: 40, message: TO_ADDRESS });
    if (r.invite) limits.push({ key: `invite ${r.invite}`, day: 100, message: 'A lot of people used this invite today. Try again tomorrow, or ask for a new invite link.' });
    // People who already have an account can sign in whatever happens here.
    limits.push({ key: 'new', day: 200, message: 'A lot of people signed up today. Try again tomorrow.' });
  }
  for (const l of limits) {
    if (recent.count(l.key, DAY, now) >= l.day || (l.hour && recent.count(l.key, HOUR, now) >= l.hour)) throw new HttpError(429, l.message);
  }
  for (const l of limits) recent.add(l.key, now);
}
