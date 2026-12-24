/**
 * What someone who is out of a club can still read there. They keep the albums they sent and got, with
 * the comments and reviews other people had written by the time they left, and nothing written since.
 * What they wrote themselves always shows. When they left isn't known for anyone who left before that was
 * recorded, so they see none of the others' words. Coming back shows them everything again.
 *
 * Everything that shows someone else's comment or review to a viewer goes through this, as it does
 * through blocks.ts, so a new view needs a case in server/test/visibility.test.ts. Like that file, this
 * one has no imports from views.ts.
 */
import type { DB } from './db.ts';

/** Sorts after every time (an ISO string), as '' sorts before: a member has no limit. */
const NO_LIMIT = '~';

/** The time before which others' words in a club show to `viewer`, as an SQL value. */
const readsUntilSql = (group: string, viewer: string) =>
  `CASE WHEN EXISTS (SELECT 1 FROM members rm WHERE rm.group_id = ${group} AND rm.user_id = ${viewer}) THEN '${NO_LIMIT}'
        ELSE COALESCE((SELECT dp.left_at FROM departures dp WHERE dp.group_id = ${group} AND dp.user_id = ${viewer}), '') END`;

/** What `author` wrote at `at` in a club shows to `viewer`, for use in a WHERE. */
export const canReadSql = (author: string, at: string, group: string, viewer: string) => `(${author} = ${viewer} OR ${at} < ${readsUntilSql(group, viewer)})`;

/** Whether a delivery's review shows to `viewer`, for each delivery in one club. A member also sees who hasn't written one. */
export function reviewsReadableBy(db: DB, groupId: string, viewer: string): (d: { user_id: string; reviewed_at: string | null }) => boolean {
  const { until } = db.prepare(`SELECT ${readsUntilSql('$group', '$viewer')} AS until`).get({ $group: groupId, $viewer: viewer }) as { until: string };
  return (d) => d.user_id === viewer || until === NO_LIMIT || (d.reviewed_at !== null && d.reviewed_at < until);
}

/** Records that someone is out of a club as of now, whether they left or were removed. Kept if they come back: being a member is asked first. */
export function recordDeparture(db: DB, groupId: string, userId: string, at: string) {
  db.prepare('INSERT INTO departures (group_id, user_id, left_at) VALUES (?, ?, ?) ON CONFLICT(group_id, user_id) DO UPDATE SET left_at = excluded.left_at').run(groupId, userId, at);
}
