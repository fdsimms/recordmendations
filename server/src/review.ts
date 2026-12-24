/**
 * The account App Review signs in with. They can't read an email, and sign-ups are invite-only, so
 * one email (REVIEW_EMAIL) takes one fixed code (REVIEW_CODE) with no email sent. The account is
 * given a small group with made-up members, so every screen has something on it: an album that
 * arrived today, another from yesterday with notes, and comments to report or block.
 *
 * It only ever opens that one account, which holds nothing but this made-up group, and an invite to a
 * club it made signs nobody new up (`mayRequestCode`, by the `review` mark on its users). It is built again
 * on every sign-in, so a reviewer who deletes the account (they're asked to check that works) finds
 * it whole the next time.
 */
import type { UserRow } from './auth.ts';
import { startSession } from './auth.ts';
import type { Ctx } from './context.ts';
import { iso, newId, tx, type DB } from './db.ts';
import { albumDayKey, addDaysToKey as addDays } from '../../shared/day.ts';
import { saveAlbum } from './albums.ts';
import type { ResolvedAlbum } from './music.ts';
import { createGroup } from './actions.ts';
import { HttpError } from './errors.ts';
import { DAY, HOUR, type RecentTimes } from './signInLimits.ts';

export interface ReviewAccount {
  email: string;
  /** Six digits. */
  code: string;
}

const GROUP_NAME = 'Demo club';
const MAYA = 'demo-maya@recordmendations.invalid';
const THEO = 'demo-theo@recordmendations.invalid';

export const isReviewEmail = (review: ReviewAccount | null, email: string) => !!review && email === review.email;

// Its code never changes or expires, so wrong ones are limited (an ordinary code's are in verifyCode).
// Each caller has their own tries, so nobody can use up the reviewer's. Once there have been many
// wrong codes altogether, each caller has only a few: the right one, from someone who hasn't been
// trying others, is always taken.
const WRONG_PER_HOUR = 10;
const WRONG_PER_DAY = 20;
const MANY_WRONG_PER_HOUR = 30;
const WRONG_PER_HOUR_THEN = 3;

/** The session for the review account when `code` is its code; null for anything else. `caller` is their network (clientAddress.ts). */
export async function reviewSignIn(ctx: Ctx, email: string, code: unknown, timeZone: unknown, recent: RecentTimes, caller: string): Promise<{ session: string; user: UserRow } | null> {
  const review = ctx.review;
  if (!review || email !== review.email) return null;
  const now = ctx.now().getTime();
  const theirs = `wrong review code from ${caller}`;
  const all = 'wrong review code';
  const many = recent.count(all, HOUR, now) >= MANY_WRONG_PER_HOUR;
  if (recent.count(theirs, HOUR, now) >= (many ? WRONG_PER_HOUR_THEN : WRONG_PER_HOUR) || recent.count(theirs, DAY, now) >= WRONG_PER_DAY) {
    throw new HttpError(429, 'Too many wrong codes. Wait a while, then try again.');
  }
  if (String(code ?? '').replace(/\D/g, '') !== review.code) {
    recent.add(theirs, now);
    if (!many) recent.add(all, now);
    return null;
  }
  const signedIn = startSession(ctx.db, email, ctx.now(), timeZone);
  await ensureDemo(ctx, signedIn.user);
  return signedIn;
}

function fakeUser(db: DB, email: string, name: string, now: Date): string {
  const row = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
  if (row) return row.id;
  const id = newId();
  // No notifications or emails, whatever the minute job does for them.
  db.prepare('INSERT INTO users (id, email, name, push_drops, push_activity, email_drops, nudges, review, created_at) VALUES (?, ?, ?, 0, 0, 0, 0, 1, ?)').run(id, email, name, iso(now));
  return id;
}

/** A real album when the catalog answers, otherwise just its names, so the screens still have something to show. */
async function demoAlbum(ctx: Ctx, title: string, artist: string, year: number, genre: string): Promise<string> {
  let found: ResolvedAlbum | null = null;
  try {
    const hit = (await ctx.music.search(title)).find((c) => c.artist.toLowerCase() === artist.toLowerCase() && c.title.toLowerCase().startsWith(title.toLowerCase()));
    if (hit?.appleId) found = await ctx.music.resolve({ appleId: hit.appleId });
  } catch {
    // Offline or rate limited: the fallback below.
  }
  return saveAlbum(
    ctx.db,
    found ?? { kind: 'album', title, artist, year, genre, artworkUrl: null, trackCount: null, appleId: null, spotifyId: null, links: {}, tracks: [] },
    ctx.now(),
  );
}

async function ensureDemo(ctx: Ctx, reviewer: UserRow): Promise<void> {
  const { db } = ctx;
  const now = ctx.now();
  db.prepare('UPDATE users SET name = COALESCE(name, ?), push_drops = 0, push_activity = 0, nudges = 0, review = 1 WHERE id = ?').run('App Review', reviewer.id);
  const maya = fakeUser(db, MAYA, 'Maya', now);
  const theo = fakeUser(db, THEO, 'Theo', now);

  const mayaRow = db.prepare('SELECT * FROM users WHERE id = ?').get(maya) as unknown as UserRow;
  let group = (db.prepare('SELECT id FROM groups WHERE name = ? AND created_by = ?').get(GROUP_NAME, maya) as { id: string } | undefined)?.id;
  let fresh = false;
  if (!group) {
    group = createGroup(db, mayaRow, GROUP_NAME, now);
    fresh = true;
  }
  const join = db.prepare('INSERT OR IGNORE INTO members (group_id, user_id, joined_at) VALUES (?, ?, ?)');
  for (const u of [theo, reviewer.id]) join.run(group, u, iso(now));

  let kind: string | undefined;
  let rumours: string | undefined;
  if (fresh) {
    kind = await demoAlbum(ctx, 'Kind of Blue', 'Miles Davis', 1959, 'Jazz');
    rumours = await demoAlbum(ctx, 'Rumours', 'Fleetwood Mac', 1977, 'Rock');
    const rec = db.prepare('INSERT INTO recs (id, group_id, sender_id, to_user_id, album_id, note, meaning, position, created_at) VALUES (?, ?, ?, NULL, ?, ?, ?, ?, ?)');
    const kindRec = newId();
    const rumoursRec = newId();
    rec.run(kindRec, group, maya, kind, 'Start here if you have never put on a jazz record.', 'The first album I loved all the way through.', 1, iso(now));
    rec.run(rumoursRec, group, theo, rumours, 'Good for cooking dinner to.', '', 1, iso(now));
    const comment = db.prepare('INSERT INTO comments (id, rec_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)');
    comment.run(newId(), rumoursRec, theo, 'Go Your Own Way is the one to start with.', iso(now));
    comment.run(newId(), rumoursRec, maya, 'I put this on every Sunday.', iso(now));
  }

  const recs = db.prepare('SELECT r.id, r.sender_id FROM recs r WHERE r.group_id = ?').all(group) as { id: string; sender_id: string }[];
  const kindRec = recs.find((r) => r.sender_id === maya)?.id;
  const rumoursRec = recs.find((r) => r.sender_id === theo)?.id;
  if (!kindRec || !rumoursRec) return;

  const today = albumDayKey(now, reviewer.time_zone, reviewer.drop_hour);
  const yesterday = addDays(today, -1);
  tx(db, () => {
    const give = db.prepare(
      `INSERT OR IGNORE INTO deliveries (id, rec_id, group_id, user_id, day_key, delivered_at, notified_at, listened_at, rating, review, reviewed_at, opened_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    // Maya heard Theo's album last week and liked it, so there is a review to read.
    give.run(newId(), rumoursRec, group, maya, addDays(today, -7), iso(now), iso(now), iso(now), 5, 'Still sounds new. Second Hand News is my favorite.', iso(now), iso(now));
    give.run(newId(), kindRec, group, theo, addDays(today, -6), iso(now), iso(now), iso(now), 4, 'Quiet and sharp. Good with headphones.', iso(now), iso(now));
    // The reviewer's own come already open: both albums are there to look at from the first screen.
    give.run(newId(), rumoursRec, group, reviewer.id, yesterday, iso(now), iso(now), null, null, '', null, iso(now));
    give.run(newId(), kindRec, group, reviewer.id, today, iso(now), iso(now), null, null, '', null, iso(now));
    // Each day the reviewer comes back, the same two albums are today's and yesterday's.
    const move = db.prepare('UPDATE deliveries SET day_key = ? WHERE rec_id = ? AND user_id = ?');
    move.run('moving-1', kindRec, reviewer.id);
    move.run('moving-2', rumoursRec, reviewer.id);
    move.run(yesterday, rumoursRec, reviewer.id);
    move.run(today, kindRec, reviewer.id);
  });
}
