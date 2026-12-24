/**
 * Profiles: what a person (or a group) has sent, as the reader may see it. Only picks that have
 * reached the reader count, so nothing lined up ever shows, and only in groups the reader is in.
 * The ratings follow the album page's rules (reviewsHiddenFrom, usesRatings, blocks).
 */
import type { GroupProfile, PersonProfile, ProfilePick } from '../../shared/types.ts';
import { albumDayKey } from '../../shared/day.ts';
import { albumFromRow, type AlbumRow } from './albums.ts';
import { blockedBy, hasBlocked } from './blocks.ts';
import type { DB } from './db.ts';
import { notFound } from './errors.ts';
import { avatarOf, displayName, isMember, reviewsHiddenFrom, usesRatings } from './views.ts';

interface PickRow {
  id: string;
  group_id: string;
  sender_id: string;
  album_id: string;
  group_name: string;
}

/**
 * The recs the reader may see, newest first: sent, not withdrawn, in a group the reader is in, and
 * either theirs (once it has reached someone) or delivered to them. Same rule as `canSeeRec`, less any
 * they haven't opened yet.
 */
function visiblePicks(db: DB, viewer: string, filter: { senderId?: string; groupId?: string }): PickRow[] {
  const params: Record<string, string> = { $viewer: viewer };
  if (filter.senderId) params.$sender = filter.senderId;
  if (filter.groupId) params.$group = filter.groupId;
  const blocked = blockedBy(db, viewer);
  const rows = db
    .prepare(
      `SELECT r.id, r.group_id, r.sender_id, r.album_id, g.name AS group_name FROM recs r JOIN groups g ON g.id = r.group_id
       WHERE r.withdrawn_at IS NULL
         AND EXISTS (SELECT 1 FROM members m WHERE m.group_id = r.group_id AND m.user_id = $viewer)
         AND EXISTS (SELECT 1 FROM deliveries d WHERE d.rec_id = r.id AND (r.sender_id = $viewer OR (d.user_id = $viewer AND d.opened_at IS NOT NULL)))
         ${filter.senderId ? 'AND r.sender_id = $sender' : ''} ${filter.groupId ? 'AND r.group_id = $group' : ''}
       ORDER BY (SELECT MIN(day_key) FROM deliveries WHERE rec_id = r.id) DESC, r.created_at DESC LIMIT 500`,
    )
    .all(params) as unknown as PickRow[];
  return rows.filter((r) => !blocked.has(r.sender_id));
}

/** The ratings the reader may see on a rec: none while an album club hides them or the group has ratings off. */
function visibleRatings(db: DB, rec: PickRow, viewer: string, blocked: Set<string>): number[] {
  if (!usesRatings(db, rec.group_id) || reviewsHiddenFrom(db, rec, viewer)) return [];
  return (db.prepare('SELECT user_id, rating FROM deliveries WHERE rec_id = ? AND rating IS NOT NULL').all(rec.id) as { user_id: string; rating: number }[])
    .filter((d) => !blocked.has(d.user_id))
    .map((d) => d.rating);
}

const mean = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

function toPick(db: DB, rec: PickRow, ratings: number[]): ProfilePick {
  const a = albumFromRow(db.prepare('SELECT * FROM albums WHERE id = ?').get(rec.album_id) as unknown as AlbumRow);
  return {
    recId: rec.id,
    groupId: rec.group_id,
    groupName: rec.group_name,
    album: { id: a.id, kind: a.kind, title: a.title, artist: a.artist, artworkUrl: a.artworkUrl, year: a.year },
    average: mean(ratings),
  };
}

export function personProfile(db: DB, viewer: string, personId: string): PersonProfile {
  const u = db.prepare('SELECT id, name, email, avatar_color, avatar_emoji FROM users WHERE id = ?').get(personId) as { id: string; name: string | null; email: string; avatar_color: string | null; avatar_emoji: string | null } | undefined;
  if (!u || hasBlocked(db, viewer, personId)) throw notFound('That person');
  const shared = db
    .prepare(
      `SELECT g.id, g.name, theirs.joined_at FROM groups g
       JOIN members mine ON mine.group_id = g.id AND mine.user_id = $viewer
       JOIN members theirs ON theirs.group_id = g.id AND theirs.user_id = $person ORDER BY theirs.joined_at`,
    )
    .all({ $viewer: viewer, $person: personId }) as { id: string; name: string; joined_at: string }[];
  // The calendar date they joined, on the reader's clock.
  const zone = (db.prepare('SELECT time_zone FROM users WHERE id = ?').get(viewer) as { time_zone: string }).time_zone;
  const isMe = viewer === personId;
  if (!isMe && shared.length === 0) throw notFound('That person');
  const blocked = blockedBy(db, viewer);
  const recs = visiblePicks(db, viewer, { senderId: personId });
  const ratings = recs.map((r) => ({ r, ratings: visibleRatings(db, r, viewer, blocked) }));
  const genres = new Map<string, number>();
  for (const r of recs) {
    const genre = (db.prepare("SELECT genre FROM albums WHERE id = ? AND kind = 'album'").get(r.album_id) as { genre: string | null } | undefined)?.genre;
    if (genre) genres.set(genre, (genres.get(genre) ?? 0) + 1);
  }
  const theirs = isMe
    ? []
    : (db
        .prepare(
          `SELECT d.rating, r.group_id FROM deliveries d JOIN recs r ON r.id = d.rec_id
           WHERE r.sender_id = $person AND d.user_id = $viewer AND d.rating IS NOT NULL AND r.withdrawn_at IS NULL`,
        )
        .all({ $person: personId, $viewer: viewer }) as { rating: number; group_id: string }[]).filter((d) => usesRatings(db, d.group_id));
  const sentToThem = isMe
    ? null
    : (db
        .prepare(
          `SELECT COUNT(*) AS n FROM recs r WHERE r.sender_id = $viewer AND r.withdrawn_at IS NULL
             AND EXISTS (SELECT 1 FROM deliveries d WHERE d.rec_id = r.id AND d.user_id = $person)
             AND EXISTS (SELECT 1 FROM members m WHERE m.group_id = r.group_id AND m.user_id = $viewer)`,
        )
        .get({ $viewer: viewer, $person: personId }) as { n: number }).n;
  return {
    person: { id: u.id, name: displayName(u), avatar: avatarOf(u) },
    isMe,
    since: shared[0] ? albumDayKey(new Date(shared[0].joined_at), zone, 0) : null,
    groups: shared.map((g) => ({ id: g.id, name: g.name })),
    sent: recs.length,
    average: mean(ratings.flatMap((x) => x.ratings)),
    sentToThem,
    myAverage: mean(theirs.map((d) => d.rating)),
    genres: [...genres.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 4).map(([g]) => g),
    picks: ratings.slice(0, 12).map(({ r, ratings: rs }) => toPick(db, r, rs)),
  };
}

export function groupProfile(db: DB, viewer: string, groupId: string): GroupProfile {
  if (!isMember(db, groupId, viewer)) throw notFound('That club');
  const blocked = blockedBy(db, viewer);
  const recs = visiblePicks(db, viewer, { groupId });
  const rated = recs.map((r) => ({ r, ratings: visibleRatings(db, r, viewer, blocked) }));
  return {
    albums: recs.length,
    average: mean(rated.flatMap((x) => x.ratings)),
    topPicks: rated
      .filter((x) => x.ratings.length > 0)
      .sort((a, b) => mean(b.ratings)! - mean(a.ratings)! || b.ratings.length - a.ratings.length)
      .slice(0, 3)
      .map(({ r, ratings: rs }) => toPick(db, r, rs)),
  };
}
