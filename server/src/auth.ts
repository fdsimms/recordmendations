/**
 * Sign-in by email: a 6-digit code and a one-tap link in the same email, so it works whether the
 * email is opened on the phone that's signing in or somewhere else. A first sign-in makes the account.
 * Sessions are bearer tokens (the app keeps them in the Keychain, the web app in local storage);
 * only their hash is stored.
 */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { type DB, iso, newId, tx } from './db.ts';
import { HttpError } from './errors.ts';
import { normalizeInviteCode } from './actions.ts';
import type { Signups } from './context.ts';
import { DEFAULT_TIME_ZONE, isValidTimeZone } from '../../shared/day.ts';

export const SESSION_DAYS = 365;
export const CODE_MINUTES = 15;
const MAX_ATTEMPTS = 5;
const EMAIL_MAX = 200;

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const addMs = (d: Date, ms: number) => new Date(d.getTime() + ms);

export interface UserRow {
  id: string;
  email: string;
  name: string | null;
  service: string;
  podcast_service: string | null;
  time_zone: string;
  drop_hour: number;
  push_drops: number;
  push_activity: number;
  email_drops: number;
  nudges: number;
  status_key_hash: string | null;
  share_listening: number;
  show_transcripts: number;
  wrap_picks: number;
  record_player: number;
  avatar_color: string | null;
  avatar_emoji: string | null;
  activity_seen_at: string | null;
  /** 1 for App Review's account and the made-up people in its club (review.ts). */
  review: number;
  created_at: string;
}

export function normalizeEmail(raw: unknown): string {
  const email = String(raw ?? '').trim().toLowerCase();
  // The length first: the pattern takes far longer the longer the text is.
  if (email.length > EMAIL_MAX || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new HttpError(400, "That email address doesn't look right. Check it and try again.");
  }
  return email;
}

export const INVITE_ONLY_MESSAGE =
  "Recordmendations is invite-only for now. Ask someone in a club for their invite link, open it, and then sign up.";

/**
 * Whether this email may be sent a code. Anyone with an account always may. While sign-ups are
 * invite-only, a new email also needs a group's invite code (the one the invite link stored before
 * sign-in, `pendingInvite` in the app) or a place on the allowlist. App Review's clubs (review.ts) let
 * nobody new in: that account is opened by a code that never changes. Checked before a code is made,
 * so a refused email gets no email and no account. Answers what the limits on codes count
 * (signInLimits.ts): whether the email is new, and the invite that let it in.
 */
export function mayRequestCode(db: DB, signups: Signups, email: string, invite: unknown): { isNew: boolean; invite: string | null } {
  const isNew = !db.prepare('SELECT 1 FROM users WHERE email = ?').get(email);
  if (!isNew || !signups.inviteOnly || signups.allowed.includes(email)) return { isNew, invite: null };
  const code = normalizeInviteCode(invite);
  if (code && db.prepare('SELECT 1 FROM groups g JOIN users u ON u.id = g.created_by WHERE g.invite_code = ? AND u.review = 0').get(code)) return { isNew, invite: code };
  throw new HttpError(403, INVITE_ONLY_MESSAGE);
}

export function issueCode(db: DB, email: string, now: Date) {
  // Everyone's codes past the hour are long expired, so their emails aren't kept.
  db.prepare('DELETE FROM login_codes WHERE created_at <= ?').run(iso(addMs(now, -3600_000)));
  const token = randomBytes(24).toString('base64url');
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  db.prepare('INSERT INTO login_codes (id, email, code_hash, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
    newId(),
    email,
    sha256(code),
    sha256(token),
    iso(addMs(now, CODE_MINUTES * 60_000)),
    iso(now),
  );
  return { code, token };
}

interface CodeRow {
  id: string;
  email: string;
  code_hash: string;
  attempts: number;
  expires_at: string;
  used_at: string | null;
}

const EXPIRED = "That code has expired or was already used. Ask for a new one.";

/** Checks a code typed for an email address. The newest unused code is the one that counts. */
export function verifyCode(db: DB, rawEmail: unknown, rawCode: unknown, now: Date, timeZone?: unknown) {
  const email = normalizeEmail(rawEmail);
  const code = String(rawCode ?? '').replace(/\D/g, '');
  const row = db
    .prepare('SELECT id, email, code_hash, attempts, expires_at, used_at FROM login_codes WHERE email = ? AND used_at IS NULL ORDER BY created_at DESC LIMIT 1')
    .get(email) as CodeRow | undefined;
  if (!row || row.expires_at <= iso(now) || row.attempts >= MAX_ATTEMPTS) throw new HttpError(400, EXPIRED);
  const ok = code.length === 6 && timingSafeEqual(Buffer.from(sha256(code)), Buffer.from(row.code_hash));
  if (!ok) {
    // Outside any transaction: a wrong guess has to count even though the request fails.
    db.prepare('UPDATE login_codes SET attempts = attempts + 1 WHERE id = ?').run(row.id);
    const left = MAX_ATTEMPTS - row.attempts - 1;
    throw new HttpError(400, left > 0 ? "That code isn't right. Check the email and try again." : EXPIRED);
  }
  return tx(db, () => {
    const used = db.prepare('UPDATE login_codes SET used_at = ? WHERE id = ? AND used_at IS NULL').run(iso(now), row.id);
    if (!used.changes) throw new HttpError(400, EXPIRED);
    return startSession(db, email, now, timeZone);
  });
}

/** Signs in from the link in the email. */
export function verifyToken(db: DB, rawToken: unknown, now: Date, timeZone?: unknown) {
  const token = String(rawToken ?? '');
  return tx(db, () => {
    const row = db.prepare('SELECT id, email, expires_at, used_at FROM login_codes WHERE token_hash = ?').get(sha256(token)) as CodeRow | undefined;
    if (!row || row.used_at || row.expires_at <= iso(now)) throw new HttpError(400, 'That sign-in link has expired or was already used. Ask for a new code.');
    db.prepare('UPDATE login_codes SET used_at = ? WHERE id = ?').run(iso(now), row.id);
    return startSession(db, row.email, now, timeZone);
  });
}

export function startSession(db: DB, email: string, now: Date, timeZone: unknown) {
  let user = db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserRow | undefined;
  if (!user) {
    const tz = typeof timeZone === 'string' && isValidTimeZone(timeZone) ? timeZone : DEFAULT_TIME_ZONE;
    const id = newId();
    db.prepare('INSERT INTO users (id, email, time_zone, created_at) VALUES (?, ?, ?, ?)').run(id, email, tz, iso(now));
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as unknown as UserRow;
  }
  const session = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (id_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    sha256(session),
    user.id,
    iso(addMs(now, SESSION_DAYS * 86_400_000)),
    iso(now),
  );
  return { session, user };
}

export function userForSession(db: DB, session: string | undefined, now: Date): UserRow | null {
  if (!session) return null;
  const row = db
    .prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id_hash = ? AND s.expires_at > ?')
    .get(sha256(session), iso(now)) as UserRow | undefined;
  return row ?? null;
}

export function endSession(db: DB, session: string) {
  db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(session));
}

/** Ends every other sign-in this person has, keeping `session`. Returns whether any of them still worked. */
export function endOtherSessions(db: DB, userId: string, session: string, now: Date): boolean {
  const ended = db.prepare('DELETE FROM sessions WHERE user_id = ? AND id_hash != ? RETURNING expires_at').all(userId, sha256(session)) as { expires_at: string }[];
  return ended.some((s) => s.expires_at > iso(now));
}

/** Makes (or replaces) the key another app reads GET /status with. It is shown once: only its hash is kept. */
export function makeStatusKey(db: DB, userId: string): string {
  const key = `rmk_${randomBytes(24).toString('base64url')}`;
  db.prepare('UPDATE users SET status_key_hash = ? WHERE id = ?').run(sha256(key), userId);
  return key;
}

export function revokeStatusKey(db: DB, userId: string) {
  db.prepare('UPDATE users SET status_key_hash = NULL WHERE id = ?').run(userId);
}

export function userForStatusKey(db: DB, key: string | undefined): UserRow | null {
  if (!key) return null;
  return (db.prepare('SELECT * FROM users WHERE status_key_hash = ?').get(sha256(key)) as UserRow | undefined) ?? null;
}
