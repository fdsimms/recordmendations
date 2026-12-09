/**
 * Who a person has blocked, read by everything that shows or delivers someone else's words or
 * albums to a viewer. Blocking itself and reporting are in moderation.ts; this file has no
 * imports from views.ts so views.ts and drops.ts can use it.
 */
import type { DB } from './db.ts';

/** `col` is someone the viewer (bound to `viewer`) hasn't blocked, for use in a WHERE. */
export const notBlockedSql = (col: string, viewer: string) => `${col} NOT IN (SELECT blocked_id FROM blocks WHERE blocker_id = ${viewer})`;

/** Everyone this person has blocked. */
export function blockedBy(db: DB, viewerId: string): Set<string> {
  return new Set((db.prepare('SELECT blocked_id FROM blocks WHERE blocker_id = ?').all(viewerId) as { blocked_id: string }[]).map((r) => r.blocked_id));
}

/** Whether `viewerId` has blocked `userId`. */
export function hasBlocked(db: DB, viewerId: string, userId: string): boolean {
  return !!db.prepare('SELECT 1 FROM blocks WHERE blocker_id = ? AND blocked_id = ?').get(viewerId, userId);
}

/** `recCol` is a rec whose sender the viewer hasn't blocked, for use in a WHERE. */
export const recNotBlockedSql = (recCol: string, viewer: string) =>
  `${recCol} NOT IN (SELECT id FROM recs WHERE sender_id IN (SELECT blocked_id FROM blocks WHERE blocker_id = ${viewer}))`;
