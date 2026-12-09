/**
 * What someone has been playing in Apple Music, when they've chosen to share it. The phone reads it
 * from Apple (modules/apple-music) and sends the albums here; nothing is stored unless
 * `share_listening` is on, turning it off deletes what was stored, and an account's deletion takes
 * it too (ON DELETE CASCADE).
 *
 * Who sees it: only people who share a group with them (a person's taste isn't for everyone on the
 * server), never when either has blocked the other, and never once the last report is older than
 * LISTENING_FRESH_DAYS. It's about what they play, not what's lined up for anyone, so it can't
 * reveal a pick; the rules here are the whole of it, and sharedListening.test.ts covers each one.
 */
import { cleanListening, LISTENING_FRESH_DAYS } from '../../shared/appleMusic.ts';
import type { Listening, ListeningAlbum } from '../../shared/types.ts';
import type { UserRow } from './auth.ts';
import { type DB, iso } from './db.ts';
import { HttpError, notFound } from './errors.ts';
import { displayName, isMember } from './views.ts';

/** A phone's report of what the person has been playing. Refused unless they've turned sharing on. */
export function saveListening(db: DB, user: UserRow, albums: unknown, now: Date) {
  if (!user.share_listening) throw new HttpError(400, 'Turn on "Share what I\'m playing" in Settings first.');
  const clean = cleanListening(albums);
  if (!clean) throw new HttpError(400, "That list of albums didn't look right. Try again in a minute.");
  db.prepare('INSERT INTO listening (user_id, albums, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET albums = excluded.albums, updated_at = excluded.updated_at').run(user.id, JSON.stringify(clean), iso(now));
}

export function clearListening(db: DB, userId: string) {
  db.prepare('DELETE FROM listening WHERE user_id = ?').run(userId);
}

interface Row {
  user_id: string;
  name: string | null;
  email: string;
  albums: string;
}

/**
 * The reader's view of these people's listening: those who share it, are in a group with the reader,
 * haven't blocked them and haven't been blocked, and reported recently. The reader never sees their own here.
 */
function visibleListening(db: DB, viewer: string, only: { personId?: string; groupId?: string }, now: Date): Listening[] {
  const params: Record<string, string> = { $viewer: viewer, $since: iso(new Date(now.getTime() - LISTENING_FRESH_DAYS * 86_400_000)) };
  if (only.personId) params.$person = only.personId;
  if (only.groupId) params.$group = only.groupId;
  const rows = db
    .prepare(
      `SELECT l.user_id, u.name, u.email, l.albums FROM listening l JOIN users u ON u.id = l.user_id
       WHERE u.share_listening = 1 AND l.updated_at >= $since AND l.user_id != $viewer
         AND EXISTS (SELECT 1 FROM members mine JOIN members theirs ON theirs.group_id = mine.group_id
                     WHERE mine.user_id = $viewer AND theirs.user_id = l.user_id ${only.groupId ? 'AND mine.group_id = $group' : ''})
         AND NOT EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker_id = $viewer AND b.blocked_id = l.user_id) OR (b.blocker_id = l.user_id AND b.blocked_id = $viewer))
         ${only.personId ? 'AND l.user_id = $person' : ''}
       ORDER BY u.name, l.user_id`,
    )
    .all(params) as unknown as Row[];
  return rows
    .map((r) => ({ userId: r.user_id, name: displayName(r), albums: JSON.parse(r.albums) as ListeningAlbum[] }))
    .filter((l) => l.albums.length > 0);
}

/** One person's listening as the reader may see it, or null (not shared, not in a shared group, blocked, or out of date). */
export function personListening(db: DB, viewer: string, personId: string, now: Date): Listening | null {
  return visibleListening(db, viewer, { personId }, now)[0] ?? null;
}

/** The listening of the other people the reader shares a group with (or only one group, which they must be in), for those who share it. */
export function friendsListening(db: DB, viewer: string, groupId: string | undefined, now: Date): Listening[] {
  if (groupId && !isMember(db, groupId, viewer)) throw notFound('That group');
  return visibleListening(db, viewer, { groupId }, now);
}
