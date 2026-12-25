/**
 * The evening-before reminder that someone's pick is due and they have nothing lined up: at 7 PM
 * their time, for an album day tomorrow. Only where there's one person whose pick it is:
 * - two people sending each other albums: "Maya's album tomorrow is up to you";
 * - an album club: the member whose turn comes next ("Your turn in Team Tunes tomorrow").
 * A bigger group where everyone gets their own album has no single "your turn", so no reminder there.
 * Each one is sent once (nudges_sent), however often the timer runs, and can be turned off in Settings.
 */
import { addDaysToKey, isDropDay, wallClock, type Cadence } from '../../shared/day.ts';
import type { GroupShares, ShareKind } from '../../shared/types.ts';
import type { UserRow } from './auth.ts';
import type { Ctx } from './context.ts';
import { type DB, iso } from './db.ts';
import { memberOrder } from './drops.ts';
import { layout } from './mail.ts';
import { pushTo } from './push.ts';
import { displayName, goingOut, linedUp, parseShares } from './views.ts';

export const NUDGE_HOUR = 19;

export interface Nudge {
  userId: string;
  groupId: string;
  /** The album day it's about: tomorrow, for them. */
  dayKey: string;
  title: string;
  body: string;
}

const pad = (n: number) => String(n).padStart(2, '0');
// A group that takes one kind names it ("album"); one that takes several says "pick".
const ONE: Record<ShareKind, [string, string]> = { albums: ['album', 'an album'], episodes: ['episode', 'an episode'], videos: ['pick', 'a pick'] };
const noun = (shares: GroupShares) => (shares.length === 1 ? ONE[shares[0]][0] : 'pick');
const aNoun = (shares: GroupShares) => (shares.length === 1 ? ONE[shares[0]][1] : 'a pick');

/** Whose turn an album club's next pick is: whoever picked least recently, then who joined first. */
export function nextClubTurn(db: DB, groupId: string): string | null {
  const last = new Map(
    (
      db
        .prepare('SELECT r.sender_id AS sender, MAX(c.day_key) AS at FROM club_days c JOIN recs r ON r.id = c.rec_id WHERE c.group_id = ? GROUP BY r.sender_id')
        .all(groupId) as { sender: string; at: string }[]
    ).map((r) => [r.sender, r.at]),
  );
  const order = memberOrder(db, groupId);
  return [...order].sort((a, b) => (last.get(a) ?? '').localeCompare(last.get(b) ?? '') || order.indexOf(a) - order.indexOf(b))[0] ?? null;
}

/** A group row as `dueNudges` and `pickDuties` read it. */
interface PickRow extends UserRow {
  g_id: string;
  g_name: string;
  mode: string;
  cadence: Cadence;
  weekly_day: number;
  shares: string;
  paused: number;
  member_count: number;
}

const PICK_ROWS = `SELECT u.*, g.id AS g_id, g.name AS g_name, g.mode, g.cadence, g.weekly_day, g.shares, g.paused,
              (SELECT COUNT(*) FROM members WHERE group_id = g.id) AS member_count
       FROM users u JOIN members m ON m.user_id = u.id JOIN groups g ON g.id = m.group_id`;

/** The calendar day after the one the person is in now, in their own time zone. */
function tomorrowFor(r: UserRow, now: Date): string {
  const w = wallClock(now, r.time_zone);
  return addDaysToKey(`${w.year}-${pad(w.month)}-${pad(w.day)}`, 1);
}

/**
 * What a group's next album day asks of this person, if anything: it is an album day tomorrow, the
 * group isn't paused, they have nothing lined up and it's their pick (one other person, or their
 * turn in a club). The evening reminder and the status route (dundundun's task) both read it, so
 * they can't disagree. `forName` is the other person, for two people sending to each other.
 */
function pickFor(db: DB, r: PickRow, tomorrow: string, now: Date): (Nudge & { forName: string | null }) | null {
  if (r.paused || !isDropDay(tomorrow, r.cadence, r.weekly_day)) return null;
  if (goingOut(db, r.id, r.g_id, now) > 0) return null;
  if (r.mode === 'club') {
    if (r.member_count < 2 || nextClubTurn(db, r.g_id) !== r.id) return null;
    if (db.prepare('SELECT 1 FROM club_days WHERE group_id = ? AND day_key = ?').get(r.g_id, tomorrow)) return null;
    return {
      userId: r.id,
      groupId: r.g_id,
      dayKey: tomorrow,
      title: `Your turn in ${r.g_name} tomorrow`,
      body: linedUp(db, r.id, r.g_id, now) > 0
        ? 'What you have lined up was for one person. Send it to everyone or line up another tonight, or the turn passes to the next person.'
        : `Line up ${aNoun(parseShares(r.shares))} tonight, or the turn passes to the next person.`,
      forName: null,
    };
  }
  if (r.member_count !== 2) return null;
  const other = db.prepare('SELECT u.name, u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.user_id != ?').get(r.g_id, r.id) as {
    name: string | null;
    email: string;
  };
  const name = displayName(other);
  return {
    userId: r.id,
    groupId: r.g_id,
    dayKey: tomorrow,
    title: `${name}'s ${noun(parseShares(r.shares))} tomorrow is up to you`,
    body: `You have nothing lined up for ${name} yet.`,
    forName: name,
  };
}

/** The picks a person owes right now, one per group, whatever the hour and their reminder setting. */
export function pickDuties(db: DB, userId: string, now: Date): (Nudge & { forName: string | null; groupName: string })[] {
  const rows = db.prepare(`${PICK_ROWS} WHERE u.id = ?`).all(userId) as unknown as PickRow[];
  return rows.flatMap((r) => {
    const pick = pickFor(db, r, tomorrowFor(r, now), now);
    return pick ? [{ ...pick, groupName: r.g_name }] : [];
  });
}

export function dueNudges(db: DB, now: Date): Nudge[] {
  const rows = db.prepare(`${PICK_ROWS} WHERE u.nudges = 1`).all() as unknown as PickRow[];
  const out: Nudge[] = [];
  for (const r of rows) {
    if (wallClock(now, r.time_zone).hour < NUDGE_HOUR) continue;
    const tomorrow = tomorrowFor(r, now);
    if (db.prepare('SELECT 1 FROM nudges_sent WHERE user_id = ? AND group_id = ? AND day_key = ?').get(r.id, r.g_id, tomorrow)) continue;
    const pick = pickFor(db, r, tomorrow, now);
    if (pick) out.push({ userId: pick.userId, groupId: pick.groupId, dayKey: pick.dayKey, title: pick.title, body: pick.body });
  }
  return out;
}

/** Sends the reminders that are due: a notification, and an email for someone who gets emails. Never throws. */
export async function sendNudges(ctx: Ctx, now: Date) {
  for (const n of dueNudges(ctx.db, now)) {
    const res = ctx.db.prepare('INSERT OR IGNORE INTO nudges_sent (user_id, group_id, day_key, sent_at) VALUES (?, ?, ?, ?)').run(n.userId, n.groupId, n.dayKey, iso(now));
    if (!res.changes) continue;
    await pushTo(ctx.db, ctx.pusher, n.userId, { title: n.title, body: n.body, data: { path: `/send?groupId=${n.groupId}` } });
    const user = ctx.db.prepare('SELECT email, email_drops FROM users WHERE id = ?').get(n.userId) as { email: string; email_drops: number };
    if (!user.email_drops) continue;
    const url = `${ctx.webUrl}send?groupId=${n.groupId}`;
    try {
      await ctx.mailer.send({
        to: user.email,
        subject: n.title,
        text: `${n.body}\n\nPick one: ${url}\n\nTo stop these reminders, turn off "Remind me when it's my pick" in the app's Settings.`,
        html: layout({
          heading: n.title,
          lines: [n.body],
          button: { label: 'Pick one', url },
          footer: `To stop these reminders, turn off "Remind me when it's my pick" in the app's Settings.`,
        }),
      });
    } catch (e) {
      console.error('nudge email failed', e);
    }
  }
}
