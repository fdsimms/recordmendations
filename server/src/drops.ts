/**
 * The daily drop. Each member gets at most one album a day in each group, at their own drop hour
 * (shared/day.ts). `deliverDue` is the one place a delivery is made; the minute timer, opening the
 * app and queueing an album all call it, so whichever comes first wins and the rest find the day
 * already taken (the deliveries_one_a_day index makes that hold even if two race).
 *
 * An album only arrives during the drop window, the first 11 hours after someone's drop hour (7 AM
 * to 6 PM by default). An album queued in the evening for someone who has nothing yet today waits
 * for the morning, instead of landing at 10 PM and leaving the next day empty.
 */
import { albumDayKey, wallClock } from '../../shared/day.ts';
import { pickNextRec, type PendingRec } from '../../shared/rotation.ts';
import { linkFor, SERVICE_NAMES, type Service } from '../../shared/links.ts';
import type { Ctx } from './context.ts';
import { type DB, iso, newId } from './db.ts';
import type { UserRow } from './auth.ts';
import { getAlbum } from './albums.ts';
import { pushTo } from './push.ts';
import { layout } from './mail.ts';

export const DROP_WINDOW_HOURS = 11;

export function inDropWindow(now: Date, timeZone: string, dropHour: number): boolean {
  const h = wallClock(now, timeZone).hour;
  return (h - dropHour + 24) % 24 < DROP_WINDOW_HOURS;
}

/** The recs lined up for someone in a group that haven't reached them, oldest sender turn first. */
export function pendingFor(db: DB, groupId: string, userId: string): PendingRec[] {
  return (
    db
      .prepare(
        `SELECT r.id AS recId, r.sender_id AS senderId, r.position, r.created_at AS createdAt
         FROM recs r
         WHERE r.group_id = ? AND r.sender_id != ? AND r.withdrawn_at IS NULL
           AND (r.to_user_id = ? OR r.to_user_id IS NULL)
           AND r.sender_id IN (SELECT user_id FROM members WHERE group_id = r.group_id)
           AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.rec_id = r.id AND d.user_id = ?)
           AND NOT EXISTS (
             SELECT 1 FROM deliveries d2 JOIN recs r2 ON r2.id = d2.rec_id
             WHERE d2.user_id = ? AND d2.group_id = r.group_id AND r2.album_id = r.album_id)`,
      )
      .all(groupId, userId, userId, userId, userId) as unknown as PendingRec[]
  );
}

export function memberOrder(db: DB, groupId: string): string[] {
  return (db.prepare('SELECT user_id FROM members WHERE group_id = ? ORDER BY joined_at, user_id').all(groupId) as { user_id: string }[]).map((r) => r.user_id);
}

/** Makes today's delivery for one member of one group if it's due and something is waiting. Returns its id. */
export function deliverDue(db: DB, groupId: string, user: UserRow, now: Date): string | null {
  if (!inDropWindow(now, user.time_zone, user.drop_hour)) return null;
  const dayKey = albumDayKey(now, user.time_zone, user.drop_hour);
  const taken = db.prepare('SELECT 1 FROM deliveries WHERE group_id = ? AND user_id = ? AND day_key = ? AND imported = 0').get(groupId, user.id, dayKey);
  if (taken) return null;
  const order = memberOrder(db, groupId);
  if (!order.includes(user.id)) return null;
  const last = new Map(
    (
      db
        .prepare(
          `SELECT r.sender_id AS sender, MAX(d.delivered_at) AS at FROM deliveries d JOIN recs r ON r.id = d.rec_id
           WHERE d.group_id = ? AND d.user_id = ? GROUP BY r.sender_id`,
        )
        .all(groupId, user.id) as { sender: string; at: string }[]
    ).map((r) => [r.sender, r.at]),
  );
  const next = pickNextRec(pendingFor(db, groupId, user.id), last, order);
  if (!next) return null;
  const id = newId();
  const res = db
    .prepare('INSERT OR IGNORE INTO deliveries (id, rec_id, group_id, user_id, day_key, delivered_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, next.recId, groupId, user.id, dayKey, iso(now));
  return res.changes ? id : null;
}

/** Every member's drop in every group: run by the timer. Returns the new deliveries' ids. */
export function deliverAllDue(db: DB, now: Date): string[] {
  const rows = db.prepare('SELECT m.group_id, u.* FROM members m JOIN users u ON u.id = m.user_id').all() as unknown as (UserRow & { group_id: string })[];
  const out: string[] = [];
  for (const r of rows) {
    const id = deliverDue(db, r.group_id, r, now);
    if (id) out.push(id);
  }
  return out;
}

/** Drops for everyone a new rec could reach, right away: called when an album is queued. */
export function deliverForRec(db: DB, recId: string, now: Date): string[] {
  const rec = db.prepare('SELECT group_id, sender_id, to_user_id FROM recs WHERE id = ?').get(recId) as { group_id: string; sender_id: string; to_user_id: string | null };
  const users = (
    rec.to_user_id
      ? db.prepare('SELECT u.* FROM users u JOIN members m ON m.user_id = u.id AND m.group_id = ? WHERE u.id = ?').all(rec.group_id, rec.to_user_id)
      : db.prepare('SELECT u.* FROM users u JOIN members m ON m.user_id = u.id AND m.group_id = ? WHERE u.id != ?').all(rec.group_id, rec.sender_id)
  ) as unknown as UserRow[];
  return users.map((u) => deliverDue(db, rec.group_id, u, now)).filter((id): id is string => !!id);
}

/**
 * Tells each person about their new album, once: a notification on their phone, and an email if
 * they asked for one. `quietFor` is someone already looking at the app, who needs neither.
 */
export async function announce(ctx: Ctx, deliveryIds: string[], quietFor?: string) {
  for (const id of deliveryIds) {
    const d = ctx.db
      .prepare(
        `SELECT d.id, d.rec_id, d.user_id, d.notified_at, r.album_id, r.note, s.name AS sender_name, g.name AS group_name,
                (SELECT COUNT(*) FROM members WHERE group_id = d.group_id) AS member_count
         FROM deliveries d JOIN recs r ON r.id = d.rec_id JOIN users s ON s.id = r.sender_id JOIN groups g ON g.id = d.group_id
         WHERE d.id = ?`,
      )
      .get(id) as
      | { id: string; rec_id: string; user_id: string; notified_at: string | null; album_id: string; note: string; sender_name: string | null; group_name: string; member_count: number }
      | undefined;
    if (!d || d.notified_at) continue;
    ctx.db.prepare('UPDATE deliveries SET notified_at = ? WHERE id = ?').run(iso(ctx.now()), id);
    if (d.user_id === quietFor) continue;
    const user = ctx.db.prepare('SELECT * FROM users WHERE id = ?').get(d.user_id) as unknown as UserRow;
    const album = getAlbum(ctx.db, d.album_id);
    const sender = d.sender_name ?? 'Someone';
    const where = d.member_count > 2 ? ` in ${d.group_name}` : '';
    if (user.push_drops) {
      await pushTo(ctx.db, ctx.pusher, user.id, {
        title: `Today's album from ${sender}${where}`,
        body: `${album.title} by ${album.artist}${d.note ? `: "${d.note}"` : ''}`,
        data: { path: `/rec/${d.rec_id}` },
      });
    }
    if (user.email_drops) {
      const service = user.service as Service;
      const open = linkFor(service, album);
      const appUrl = `${ctx.webUrl}rec/${d.rec_id}`;
      const lines = [`${sender} picked ${album.title} by ${album.artist} for you today${where}.`];
      if (d.note) lines.push(`"${d.note}"`);
      lines.push(`Open it in ${SERVICE_NAMES[service]}: ${open.url}`);
      try {
        await ctx.mailer.send({
          to: user.email,
          subject: `Today's album: ${album.title} by ${album.artist}`,
          text: `${lines.join('\n\n')}\n\nRate it and leave a note: ${appUrl}\n\nTo stop these emails, turn off "Email me each album" in Settings.`,
          html: layout({
            heading: `${album.title}`,
            lines: [`by ${album.artist}`, ...lines.slice(0, d.note ? 2 : 1)],
            image: album.artworkUrl,
            button: { label: `Open in ${SERVICE_NAMES[service]}`, url: open.url },
            footer: `Rate it and leave a note at ${appUrl}. To stop these emails, turn off "Email me each album" in Settings.`,
          }),
        });
      } catch (e) {
        console.error('drop email failed', e);
      }
    }
  }
}
