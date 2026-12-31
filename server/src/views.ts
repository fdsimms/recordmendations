/**
 * What each screen reads. Visibility rules live here:
 * - An album lined up for someone is a surprise: they see how many are waiting and from whom,
 *   never which ones, until it arrives.
 * - A rec, its reviews and its comments are seen by its sender and by whoever it has reached.
 *   Another member it hasn't reached yet gets "isn't there" (404), so nothing is spoiled.
 * - One that has arrived stays a surprise until they open it: `wrapped` tells the screen, and the lists that
 *   would name it leave it out.
 * - Someone out of the club keeps what they had, and none of what the others write after (departures.ts).
 */
import { NO_AVATAR, type AvatarLook } from '../../shared/avatar.ts';
import { clubColor } from '../../shared/clubColor.ts';
import { SHARE_KINDS, trackKey, type ShareKind } from '../../shared/types.ts';
import type { Activity, Comment, Delivery, Group, GroupMode, GroupShares, HistoryItem, Me, Person, QueuedRec, RecDetail, Review, ShelfReview, TodayView, Track } from '../../shared/types.ts';
import { addDaysToKey, albumDayKey, isDropDay, listeningStreak, nextDropDay, type Cadence } from '../../shared/day.ts';
import { defaultPodcastService, type PodcastService, type Service } from '../../shared/links.ts';
import type { Wrap } from '../../shared/wrap.ts';
import type { UserRow } from './auth.ts';
import type { DB } from './db.ts';
import { notFound } from './errors.ts';
import { albumFromRow, getAlbum, type AlbumRow } from './albums.ts';
import { blockedBy, hasBlocked, notBlockedSql, recNotBlockedSql } from './blocks.ts';
import { canReadSql, reviewsReadableBy } from './departures.ts';
import { clubDayOpen, clubDayOver, clubHadAlbum, clubPending, finishesFor, heldPick, isHeld, pendingFor, startedBeforeJoinSql } from './drops.ts';

export const displayName = (u: { name: string | null; email?: string }) => u.name?.trim() || (u.email ? u.email.split('@')[0] : 'Someone');

export const avatarOf = (u: { avatar_color: string | null; avatar_emoji: string | null }): AvatarLook => ({ color: u.avatar_color, emoji: u.avatar_emoji });

export function meView(u: UserRow): Me {
  return {
    id: u.id,
    name: displayName(u),
    avatar: avatarOf(u),
    email: u.email,
    service: u.service as Service,
    podcastService: (u.podcast_service as PodcastService | null) ?? defaultPodcastService(u.service as Service),
    timeZone: u.time_zone,
    dropHour: u.drop_hour,
    pushDrops: !!u.push_drops,
    pushActivity: !!u.push_activity,
    emailDrops: !!u.email_drops,
    nudges: !!u.nudges,
    statusKey: !!u.status_key_hash,
    shareListening: !!u.share_listening,
    showTranscripts: !!u.show_transcripts,
    wrapPicks: !!u.wrap_picks,
    recordPlayer: !!u.record_player,
    needsSetup: !u.name,
  };
}

function person(db: DB, id: string): Person {
  const u = db.prepare('SELECT id, name, email, avatar_color, avatar_emoji FROM users WHERE id = ?').get(id) as { id: string; name: string | null; email: string; avatar_color: string | null; avatar_emoji: string | null } | undefined;
  return u ? { id: u.id, name: displayName(u), avatar: avatarOf(u) } : { id, name: 'Someone who left', avatar: NO_AVATAR };
}

/** A group's stored `shares` ('albums,episodes') as the set it means. Unknown words are dropped; nothing left means albums. */
export function parseShares(stored: string): GroupShares {
  const kinds = stored.split(',').filter((k): k is ShareKind => SHARE_KINDS.includes(k as ShareKind));
  return kinds.length ? kinds : ['albums'];
}

export function groupShares(db: DB, groupId: string): GroupShares {
  return parseShares((db.prepare('SELECT shares FROM groups WHERE id = ?').get(groupId) as { shares: string }).shares);
}

export function members(db: DB, groupId: string): Person[] {
  return (db.prepare('SELECT u.id, u.name, u.email, u.avatar_color, u.avatar_emoji FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? ORDER BY m.joined_at, m.rowid').all(groupId) as {
    id: string;
    name: string | null;
    email: string;
    avatar_color: string | null;
    avatar_emoji: string | null;
  }[]).map((u) => ({ id: u.id, name: displayName(u), avatar: avatarOf(u) }));
}

export function isAdmin(db: DB, groupId: string, userId: string) {
  return !!db.prepare('SELECT 1 FROM members WHERE group_id = ? AND user_id = ? AND admin = 1').get(groupId, userId);
}

export function isMember(db: DB, groupId: string, userId: string) {
  return !!db.prepare('SELECT 1 FROM members WHERE group_id = ? AND user_id = ?').get(groupId, userId);
}

export function groupsFor(db: DB, userId: string): Group[] {
  const rows = db
    .prepare('SELECT g.* FROM groups g JOIN members m ON m.group_id = g.id WHERE m.user_id = ? ORDER BY m.joined_at, m.rowid')
    .all(userId) as unknown as { id: string; name: string; invite_code: string; mode: GroupMode; cadence: Cadence; weekly_day: number; shares: string; ratings: number; paused: number; color: string | null }[];
  return rows.map((g) => ({
    id: g.id,
    name: g.name,
    inviteCode: g.invite_code,
    members: members(db, g.id),
    mode: g.mode,
    cadence: g.cadence,
    weeklyDay: g.weekly_day,
    shares: parseShares(g.shares),
    ratings: !!g.ratings,
    paused: !!g.paused,
    color: clubColor(g.id, g.color),
    admins: (db.prepare('SELECT user_id FROM members WHERE group_id = ? AND admin = 1 ORDER BY joined_at, rowid').all(g.id) as { user_id: string }[]).map((m) => m.user_id),
  }));
}

interface DeliveryRow {
  id: string;
  rec_id: string;
  group_id: string;
  user_id: string;
  day_key: string;
  delivered_at: string;
  listened_at: string | null;
  rating: number | null;
  review: string;
  favorite_tracks: string;
  reviewed_at: string | null;
  draft: string | null;
  comments_read_at: string | null;
  /** Null while it's still wrapped. */
  opened_at: string | null;
}

/**
 * Whether someone has a pick they haven't opened yet. Whatever could name the album to them (the Shelf, a
 * profile, the New list, a notification) leaves it out until they have.
 */
export function stillWrapped(db: DB, recId: string, userId: string): boolean {
  return !!db.prepare('SELECT 1 FROM deliveries WHERE rec_id = ? AND user_id = ? AND opened_at IS NULL').get(recId, userId);
}

/**
 * Whether a group uses star ratings. Everything that shows a rating goes through this (or, in a
 * query, `g.ratings`): with ratings off, they're kept but never shown.
 */
export function usesRatings(db: DB, groupId: string): boolean {
  return !!(db.prepare('SELECT ratings FROM groups WHERE id = ?').get(groupId) as { ratings: number } | undefined)?.ratings;
}

function reviewFrom(db: DB, d: DeliveryRow): Review {
  return {
    userId: d.user_id,
    name: person(db, d.user_id).name,
    avatar: person(db, d.user_id).avatar,
    dayKey: d.day_key,
    listenedAt: d.listened_at,
    rating: usesRatings(db, d.group_id) ? d.rating : null,
    note: d.review,
    favoriteTracks: JSON.parse(d.favorite_tracks) as string[],
    reviewedAt: d.reviewed_at,
  };
}

export interface ReviewDraft {
  rating: number | null;
  note: string;
  favoriteTracks: string[];
}

/** What everyone else sees of a delivery's review: only what was last submitted. */
export function submittedDraft(d: DeliveryRow): ReviewDraft {
  return { rating: d.rating, note: d.review, favoriteTracks: JSON.parse(d.favorite_tracks) as string[] };
}

/** The review as its owner sees it: the draft being written when there is one, else what they submitted. */
export function draftOf(d: DeliveryRow): ReviewDraft {
  return d.draft ? (JSON.parse(d.draft) as ReviewDraft) : submittedDraft(d);
}

/** The owner's own view of their review: `reviewFrom`, with the unsent draft laid over it. Never use it for anyone else. */
function myReviewFrom(db: DB, d: DeliveryRow): Review {
  const r = reviewFrom(db, d);
  if (!d.draft) return r;
  const draft = draftOf(d);
  return { ...r, rating: usesRatings(db, d.group_id) ? draft.rating : null, note: draft.note, favoriteTracks: draft.favoriteTracks };
}

/**
 * The one person a pick is for, or null when it's for several. One lined up before anyone else was in the club
 * is kept as "for everyone", so whoever joins gets it. While there's only one person it could be for, it's theirs,
 * and is never described to them as something sent to everyone.
 */
function onlyFor(db: DB, rec: { id: string; group_id: string; sender_id: string; to_user_id: string | null }): Person | null {
  if (rec.to_user_id) return person(db, rec.to_user_id);
  const people = db
    .prepare('SELECT user_id FROM members WHERE group_id = $group AND user_id != $sender UNION SELECT user_id FROM deliveries WHERE rec_id = $rec LIMIT 2')
    .all({ $group: rec.group_id, $sender: rec.sender_id, $rec: rec.id }) as { user_id: string }[];
  return people.length === 1 ? person(db, people[0].user_id) : null;
}

export function deliveryView(db: DB, d: DeliveryRow): Delivery {
  const rec = db
    .prepare('SELECT r.*, g.name AS group_name, EXISTS (SELECT 1 FROM club_days c WHERE c.rec_id = r.id) AS club FROM recs r JOIN groups g ON g.id = r.group_id WHERE r.id = ?')
    .get(d.rec_id) as {
    id: string;
    group_id: string;
    club: number;
    sender_id: string;
    album_id: string;
    note: string;
    meaning: string;
    favorite_tracks: string;
    to_user_id: string | null;
    group_name: string;
    wrap: Wrap;
  };
  const counts = db
    .prepare(
      `SELECT COUNT(*) AS n, SUM(CASE WHEN created_at > $read AND user_id != $me THEN 1 ELSE 0 END) AS unread FROM comments
       WHERE rec_id = $rec AND ${notBlockedSql('user_id', '$me')} AND ${canReadSql('user_id', 'created_at', '$group', '$me')}`,
    )
    .get({ $read: d.comments_read_at ?? '', $me: d.user_id, $rec: d.rec_id, $group: d.group_id }) as { n: number; unread: number | null };
  return {
    id: d.id,
    recId: d.rec_id,
    groupId: d.group_id,
    groupName: rec.group_name,
    dayKey: d.day_key,
    from: person(db, rec.sender_id),
    note: rec.note,
    meaning: rec.meaning,
    favoriteTracks: JSON.parse(rec.favorite_tracks) as string[],
    toEveryone: !onlyFor(db, rec),
    club: !!rec.club,
    ratings: usesRatings(db, d.group_id),
    album: getAlbum(db, rec.album_id),
    mine: myReviewFrom(db, d),
    unsent: !!d.draft,
    commentCount: counts.n,
    unreadComments: counts.unread ?? 0,
    wrapped: d.opened_at === null ? rec.wrap : null,
  };
}

export function deliveryRow(db: DB, id: string): DeliveryRow | undefined {
  return db.prepare('SELECT * FROM deliveries WHERE id = ?').get(id) as DeliveryRow | undefined;
}

export function todayView(db: DB, user: UserRow, now: Date): TodayView {
  const dayKey = albumDayKey(now, user.time_zone, user.drop_hour);
  const groups = groupsFor(db, user.id).map((g) => {
    const today = db
      .prepare(`SELECT * FROM deliveries WHERE group_id = ? AND user_id = ? AND day_key = ? AND imported = 0 AND ${recNotBlockedSql('rec_id', '?')}`)
      .get(g.id, user.id, dayKey, user.id) as DeliveryRow | undefined;
    // With nothing new today, the unheard one that's holding the next back stays where today's would be.
    const held = today ? null : heldPick(db, g.id, user, dayKey);
    const bySender = new Map<string, number>();
    const pending = g.mode === 'club' ? clubPending(db, g.id).filter((p) => p.senderId !== user.id && !hasBlocked(db, user.id, p.senderId)) : pendingFor(db, g.id, user.id);
    for (const p of pending) bySender.set(p.senderId, (bySender.get(p.senderId) ?? 0) + 1);
    return {
      group: { id: g.id, name: g.name, mode: g.mode, cadence: g.cadence, weeklyDay: g.weeklyDay, shares: g.shares, paused: g.paused, color: g.color },
      members: g.members,
      today: today ? deliveryView(db, today) : held ? deliveryView(db, deliveryRow(db, held)!) : null,
      earlier: g.mode === 'club' ? unheardClubPicks(db, user, g.id, dayKey).map((d) => deliveryView(db, d)) : [],
      waiting: [...bySender].map(([id, count]) => ({ from: person(db, id), count })),
      // Counted as their queue counts it, which says nothing about a pick still wrapped (`stillQueued`).
      myLinedUp: g.mode === 'club' ? goingOut(db, user.id, g.id, now) : 0,
      dropToday: isDropDay(dayKey, g.cadence, g.weeklyDay),
      nextDropDay: nextDropDay(dayKey, g.cadence, g.weeklyDay),
      openToday:
        g.mode === 'club' &&
        !g.paused &&
        isDropDay(dayKey, g.cadence, g.weeklyDay) &&
        clubPending(db, g.id).length === 0 &&
        clubDayOpen(db, g.id, dayKey, user.id, now) &&
        !db.prepare('SELECT 1 FROM club_days WHERE group_id = ? AND day_key = ?').get(g.id, dayKey),
      myPick: g.mode === 'club' ? myClubPick(db, g.id, user.id, dayKey, g.members.length) : null,
    };
  });
  const backlog = (
    db
      .prepare(`SELECT * FROM deliveries WHERE user_id = ? AND listened_at IS NULL AND day_key < ? AND imported = 0 AND ${recNotBlockedSql('rec_id', '?')} ORDER BY day_key DESC LIMIT 30`)
      .all(user.id, dayKey, user.id) as unknown as DeliveryRow[]
  ).map((d) => deliveryView(db, d));
  const albums = (db.prepare('SELECT day_key, listened_at FROM deliveries WHERE user_id = ? AND imported = 0').all(user.id) as { day_key: string; listened_at: string | null }[]).map(
    (r) => ({ dayKey: r.day_key, listened: !!r.listened_at }),
  );
  // One with a card of its own is left out of the list below. Club ones stay, for apps that don't draw `earlier`.
  const shown = new Set(groups.map((g) => g.today?.id));
  return { dayKey, dropHour: user.drop_hour, streak: listeningStreak(albums, dayKey), groups, backlog: backlog.filter((d) => !shown.has(d.id)), activity: activityFor(db, user, now) };
}

/** How far back an unheard club pick keeps its own card on Today. Older ones are in "Still to listen". */
const UNHEARD_DAYS = 7;

/** Where everyone gets the same pick: recent days' ones this person hasn't listened to (or only did today), oldest first. */
function unheardClubPicks(db: DB, user: UserRow, groupId: string, dayKey: string): DeliveryRow[] {
  const rows = db
    .prepare(
      `SELECT * FROM deliveries WHERE group_id = ? AND user_id = ? AND day_key < ? AND day_key >= ? AND imported = 0 AND ${recNotBlockedSql('rec_id', '?')}
       ORDER BY day_key, delivered_at`,
    )
    .all(groupId, user.id, dayKey, addDaysToKey(dayKey, -UNHEARD_DAYS), user.id) as unknown as DeliveryRow[];
  return rows.filter((d) => !d.listened_at || albumDayKey(new Date(d.listened_at), user.time_zone, user.drop_hour) >= dayKey);
}

/** Today's club album when it's this person's pick: how far it has gone round. */
function myClubPick(db: DB, groupId: string, userId: string, dayKey: string, memberCount: number) {
  const row = db
    .prepare('SELECT r.id, r.album_id FROM club_days c JOIN recs r ON r.id = c.rec_id WHERE c.group_id = ? AND c.day_key = ? AND r.sender_id = ?')
    .get(groupId, dayKey, userId) as { id: string; album_id: string } | undefined;
  if (!row) return null;
  const a = getAlbum(db, row.album_id);
  const counts = db.prepare('SELECT COUNT(*) AS n, COUNT(listened_at) AS listened FROM deliveries WHERE rec_id = ?').get(row.id) as { n: number; listened: number };
  return { recId: row.id, album: { kind: a.kind, title: a.title, artist: a.artist, artworkUrl: a.artworkUrl, links: a.links, coverColors: a.coverColors }, delivered: counts.n, listened: counts.listened, members: memberCount - 1 };
}

/** Reviews and comments from other people on recs this person can see, since they last looked (or the last two weeks). */
export function activityFor(db: DB, user: UserRow, now: Date): Activity[] {
  const since = user.activity_seen_at ?? new Date(now.getTime() - 14 * 86_400_000).toISOString();
  // One they haven't opened stays out: its title and cover would give it away.
  const visible = `(r.sender_id = $me OR EXISTS (SELECT 1 FROM deliveries v WHERE v.rec_id = r.id AND v.user_id = $me AND v.opened_at IS NOT NULL))`;
  const reviews = db
    .prepare(
      `SELECT d.rec_id, d.user_id, CASE WHEN g.ratings THEN d.rating END AS rating, d.review, d.reviewed_at, a.title, a.artist, a.artwork_url
       FROM deliveries d JOIN recs r ON r.id = d.rec_id JOIN albums a ON a.id = r.album_id JOIN groups g ON g.id = r.group_id
       WHERE d.user_id != $me AND d.reviewed_at > $since AND ${visible}
         -- A rating alone in a group without ratings is nothing to show.
         AND (g.ratings OR d.review != '')
         -- Nothing from someone they blocked, nor on an album a blocked person sent.
         AND ${notBlockedSql('d.user_id', '$me')} AND ${notBlockedSql('r.sender_id', '$me')}
         -- Nor anything written after they left the club.
         AND ${canReadSql('d.user_id', 'd.reviewed_at', 'r.group_id', '$me')}
         -- reviewsHiddenFrom, as SQL: a club pick's reviews wait until they've rated it (or listened).
         AND (r.sender_id = $me
           OR NOT EXISTS (SELECT 1 FROM club_days cd WHERE cd.rec_id = r.id)
           OR EXISTS (SELECT 1 FROM deliveries m WHERE m.rec_id = r.id AND m.user_id = $me
                      AND CASE WHEN g.ratings THEN m.rating IS NOT NULL ELSE m.listened_at IS NOT NULL END))
       ORDER BY d.reviewed_at DESC LIMIT 20`,
    )
    .all({ $me: user.id, $since: since }) as { rec_id: string; user_id: string; rating: number | null; review: string; reviewed_at: string; title: string; artist: string; artwork_url: string | null }[];
  const comments = db
    .prepare(
      `SELECT c.rec_id, c.user_id, c.body, c.created_at, a.title, a.artist, a.artwork_url
       FROM comments c JOIN recs r ON r.id = c.rec_id JOIN albums a ON a.id = r.album_id
       WHERE c.user_id != $me AND c.created_at > $since AND ${visible}
         AND ${notBlockedSql('c.user_id', '$me')} AND ${notBlockedSql('r.sender_id', '$me')}
         AND ${canReadSql('c.user_id', 'c.created_at', 'r.group_id', '$me')}
       ORDER BY c.created_at DESC LIMIT 20`,
    )
    .all({ $me: user.id, $since: since }) as { rec_id: string; user_id: string; body: string; created_at: string; title: string; artist: string; artwork_url: string | null }[];
  const out: Activity[] = [
    ...reviews.map((r) => ({
      kind: 'review' as const,
      recId: r.rec_id,
      album: { title: r.title, artist: r.artist, artworkUrl: r.artwork_url },
      who: person(db, r.user_id),
      rating: r.rating,
      text: r.review,
      at: r.reviewed_at,
    })),
    ...comments.map((c) => ({
      kind: 'comment' as const,
      recId: c.rec_id,
      album: { title: c.title, artist: c.artist, artworkUrl: c.artwork_url },
      who: person(db, c.user_id),
      rating: null,
      text: c.body,
      at: c.created_at,
    })),
  ];
  return out.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 20);
}

interface RecRow {
  id: string;
  group_id: string;
  sender_id: string;
  to_user_id: string | null;
  album_id: string;
  note: string;
  meaning: string;
  favorite_tracks: string;
  favorite_lines: string;
  position: number;
  wrap: Wrap;
  withdrawn_at: string | null;
  created_at: string;
}

export function recRow(db: DB, id: string): RecRow | undefined {
  return db.prepare('SELECT * FROM recs WHERE id = ?').get(id) as RecRow | undefined;
}

/**
 * Members a rec still has to reach: not its sender, without it, and without that album already from someone else in the group.
 * In an album club, one that had started going out before everyone got the same pick still goes only to `finishesFor`.
 */
export function waitingFor(db: DB, rec: RecRow): Person[] {
  const ids = (
    db
      .prepare(
        `SELECT m.user_id FROM members m
         WHERE m.group_id = $g AND m.user_id != $sender AND ($to IS NULL OR m.user_id = $to)
           AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.rec_id = $rec AND d.user_id = m.user_id)
           AND NOT EXISTS (SELECT 1 FROM deliveries d2 JOIN recs r2 ON r2.id = d2.rec_id WHERE d2.user_id = m.user_id AND d2.group_id = $g AND r2.album_id = $album)
           AND NOT EXISTS (SELECT 1 FROM recs r WHERE r.id = $rec AND ${startedBeforeJoinSql('r', 'm.user_id')})
         ORDER BY m.joined_at, m.rowid`,
      )
      .all({ $g: rec.group_id, $sender: rec.sender_id, $to: rec.to_user_id, $rec: rec.id, $album: rec.album_id }) as { user_id: string }[]
  ).map((r) => r.user_id);
  const oldWay =
    !!db.prepare("SELECT 1 FROM groups WHERE id = ? AND mode = 'club'").get(rec.group_id) &&
    !!db.prepare('SELECT 1 FROM deliveries WHERE rec_id = ?').get(rec.id) &&
    !db.prepare('SELECT 1 FROM club_days WHERE rec_id = ?').get(rec.id);
  return ids.filter((id) => !oldWay || finishesFor(db, rec.id, id)).map((id) => person(db, id));
}

/** Whether a rec is no surprise to someone: they sent it, or it has arrived. */
export function hasReached(db: DB, rec: RecRow, userId: string): boolean {
  return rec.sender_id === userId || !!db.prepare('SELECT 1 FROM deliveries WHERE rec_id = ? AND user_id = ?').get(rec.id, userId);
}

export function canSeeRec(db: DB, rec: RecRow, userId: string) {
  return !hasBlocked(db, userId, rec.sender_id) && hasReached(db, rec, userId);
}

/**
 * Whether a rec is still going to someone, so it has a place in its sender's queue. One that can
 * never arrive drops out: the person it was for left, or they (or the club, as far as its sender can know:
 * `clubHadAlbum`) already had that album.
 * The queue and the limit on it (`linedUp`) both ask this, so a pick nobody can see never takes a place.
 */
export function stillQueued(db: DB, rec: RecRow, now: Date): boolean {
  const club = (db.prepare('SELECT mode FROM groups WHERE id = ?').get(rec.group_id) as { mode: string }).mode === 'club';
  if (club) {
    // In an album club a pick leaves the queue once its turn comes, whoever it has reached so far.
    if (db.prepare('SELECT 1 FROM club_days WHERE rec_id = ?').get(rec.id)) return false;
    const had = clubHadAlbum(db, rec.group_id, rec.album_id, rec.sender_id, now);
    if (had) return !had.known;
  }
  if (waitingFor(db, rec).length > 0) return true;
  // An album for everyone in a group of one is waiting for people to join, so it stays.
  return rec.to_user_id === null && (db.prepare('SELECT COUNT(*) AS n FROM members WHERE group_id = ?').get(rec.group_id) as { n: number }).n === 1;
}

/** Someone's picks in a group that haven't gone out to anyone yet: what QUEUE_MAX caps, and what a new pick can take the place of. */
export function linedUpRecs(db: DB, userId: string, groupId: string, now: Date): RecRow[] {
  const recs = db
    .prepare('SELECT r.* FROM recs r WHERE r.group_id = ? AND r.sender_id = ? AND r.withdrawn_at IS NULL AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.rec_id = r.id)')
    .all(groupId, userId) as unknown as RecRow[];
  return recs.filter((r) => stillQueued(db, r, now));
}

export const linedUp = (db: DB, userId: string, groupId: string, now: Date): number => linedUpRecs(db, userId, groupId, now).length;

/** `linedUp` without the picks held back for one person (`isHeld`): how many will go out if they do nothing. */
export const goingOut = (db: DB, userId: string, groupId: string, now: Date): number => linedUpRecs(db, userId, groupId, now).filter((r) => !isHeld(db, r.id)).length;

/**
 * The sender's queue: what they've lined up that hasn't reached everyone yet, in each group's order.
 */
export function queueView(db: DB, userId: string, now: Date): QueuedRec[] {
  const recs = db
    .prepare(
      `SELECT r.* FROM recs r JOIN members m ON m.group_id = r.group_id AND m.user_id = r.sender_id
       WHERE r.sender_id = ? AND r.withdrawn_at IS NULL ORDER BY r.group_id, r.position, r.created_at`,
    )
    .all(userId) as unknown as RecRow[];
  const out: QueuedRec[] = [];
  for (const r of recs) {
    if (!stillQueued(db, r, now)) continue;
    const delivered = (db.prepare('SELECT user_id FROM deliveries WHERE rec_id = ? ORDER BY delivered_at').all(r.id) as { user_id: string }[]).map((d) => person(db, d.user_id));
    out.push({
      id: r.id,
      groupId: r.group_id,
      album: getAlbum(db, r.album_id),
      note: r.note,
      meaning: r.meaning,
      favoriteTracks: JSON.parse(r.favorite_tracks) as string[],
      to: onlyFor(db, r),
      held: isHeld(db, r.id),
      position: r.position,
      createdAt: r.created_at,
      deliveredTo: delivered,
    });
  }
  return out;
}

/**
 * In an album club, everyone who got the pick sees the others' ratings and notes only once they've
 * rated it themselves (or listened, in a group without ratings), so nobody is swayed by whoever
 * spoke first. Its sender, who doesn't rate their
 * own pick, sees them all along. Everything that shows a review checks this: the album's page and
 * the activity feed (whose query repeats it as SQL; keep the two the same).
 */
export function reviewsHiddenFrom(db: DB, rec: { id: string; sender_id: string; group_id: string }, viewer: string): boolean {
  if (rec.sender_id === viewer) return false;
  if (!db.prepare('SELECT 1 FROM club_days WHERE rec_id = ?').get(rec.id)) return false;
  const mine = db.prepare('SELECT rating, listened_at FROM deliveries WHERE rec_id = ? AND user_id = ?').get(rec.id, viewer) as
    | { rating: number | null; listened_at: string | null }
    | undefined;
  // With ratings off, there's no rating to give: listening to it (or writing a note, which counts) opens them.
  return !mine || (usesRatings(db, rec.group_id) ? mine.rating === null : mine.listened_at === null);
}

/** How many others have reviewed a rec that reviewsHiddenFrom is keeping from the viewer. */
function hiddenReviewCount(deliveries: DeliveryRow[], viewer: string, blocked: Set<string>): number {
  return deliveries.filter((d) => d.user_id !== viewer && d.reviewed_at !== null && !blocked.has(d.user_id)).length;
}

/** What a shelf tile's popup says about one delivery; favorites are named by track, since a tile has no tracklist. */
function shelfReview(d: Pick<DeliveryRow, 'listened_at' | 'reviewed_at' | 'review' | 'favorite_tracks'>, tracks: Pick<Track, 'disc' | 'number' | 'title'>[]): ShelfReview {
  const titles = new Map(tracks.map((t) => [trackKey(t), t.title]));
  const keys = JSON.parse(d.favorite_tracks) as string[];
  return { listenedAt: d.listened_at, reviewedAt: d.reviewed_at, note: d.review, favoriteTracks: keys.flatMap((k) => titles.get(k) ?? []) };
}

/** `waitingFor` as the sender reads it: an album club's pick only goes out on its own day, so whoever's day is over isn't waiting. */
function onItsWayTo(db: DB, rec: RecRow, club: boolean, now: Date): Person[] {
  const waiting = waitingFor(db, rec);
  const day = club ? (db.prepare('SELECT day_key FROM club_days WHERE rec_id = ?').get(rec.id) as { day_key: string } | undefined) : undefined;
  if (!day) return waiting;
  return waiting.filter((p) => !clubDayOver(now, db.prepare('SELECT time_zone, drop_hour FROM users WHERE id = ?').get(p.id) as { time_zone: string; drop_hour: number }, day.day_key));
}

export function recDetail(db: DB, recId: string, viewer: string, now: Date): RecDetail {
  const rec = recRow(db, recId);
  if (!rec || !canSeeRec(db, rec, viewer)) throw notFound('That album');
  const group = db.prepare('SELECT name, mode FROM groups WHERE id = ?').get(rec.group_id) as { name: string; mode: string };
  const picked = !!db.prepare('SELECT 1 FROM club_days WHERE rec_id = ?').get(rec.id);
  const deliveries = db.prepare('SELECT * FROM deliveries WHERE rec_id = ? ORDER BY day_key, delivered_at').all(rec.id) as unknown as DeliveryRow[];
  const held = isHeld(db, rec.id);
  const mine = deliveries.find((d) => d.user_id === viewer);
  const hidden = reviewsHiddenFrom(db, rec, viewer);
  const blocked = blockedBy(db, viewer);
  const member = isMember(db, rec.group_id, viewer);
  const readable = deliveries.filter(reviewsReadableBy(db, rec.group_id, viewer));
  const comments: Comment[] = (
    db
      .prepare(`SELECT * FROM comments WHERE rec_id = $rec AND ${canReadSql('user_id', 'created_at', '$group', '$me')} ORDER BY created_at`)
      .all({ $rec: rec.id, $group: rec.group_id, $me: viewer }) as { id: string; user_id: string; body: string; created_at: string; moment_at: number | null; moment_text: string | null }[]
  )
    .filter((c) => !blocked.has(c.user_id))
    .map((c) => ({ id: c.id, userId: c.user_id, name: person(db, c.user_id).name, avatar: person(db, c.user_id).avatar, body: c.body, createdAt: c.created_at, moment: c.moment_at !== null && c.moment_text ? { at: c.moment_at, text: c.moment_text } : null }));
  return {
    id: rec.id,
    groupId: rec.group_id,
    groupName: group.name,
    from: person(db, rec.sender_id),
    to: onlyFor(db, rec),
    note: rec.note,
    meaning: rec.meaning,
    favoriteTracks: JSON.parse(rec.favorite_tracks) as string[],
    favoriteLines: JSON.parse(rec.favorite_lines) as Record<string, string>,
    album: getAlbum(db, rec.album_id),
    wrap: rec.wrap,
    createdAt: rec.created_at,
    withdrawn: !!rec.withdrawn_at,
    club: picked || (group.mode === 'club' && deliveries.length === 0 && !held),
    held,
    myDelivery: mine ? deliveryView(db, mine) : null,
    reviews: (hidden ? readable.filter((d) => d.user_id === viewer) : readable.filter((d) => !blocked.has(d.user_id))).map((d) => (d.user_id === viewer ? myReviewFrom(db, d) : reviewFrom(db, d))),
    hiddenReviews: hidden ? hiddenReviewCount(readable, viewer, blocked) : 0,
    ratings: usesRatings(db, rec.group_id),
    // This names the club's members, so its sender only sees it while they're one.
    waitingFor: rec.sender_id === viewer && member && !rec.withdrawn_at ? onItsWayTo(db, rec, group.mode === 'club', now) : [],
    canPost: member,
    comments,
  };
}

export function historyView(db: DB, userId: string, opts: { groupId?: string; personId?: string } = {}): HistoryItem[] {
  const items: HistoryItem[] = [];
  const groupFilter = opts.groupId ? 'AND r.group_id = $group' : '';
  const params: Record<string, string> = { $me: userId };
  if (opts.groupId) params.$group = opts.groupId;
  const blocked = blockedBy(db, userId);
  const commentCount = (recId: string, groupId: string) =>
    (
      db
        .prepare(`SELECT COUNT(*) AS n FROM comments WHERE rec_id = $rec AND ${notBlockedSql('user_id', '$me')} AND ${canReadSql('user_id', 'created_at', '$group', '$me')}`)
        .get({ $rec: recId, $group: groupId, $me: userId }) as { n: number }
    ).n;
  const received = db
    .prepare(
      `SELECT d.*, r.sender_id, r.to_user_id, r.album_id, g.name AS group_name FROM deliveries d
       JOIN recs r ON r.id = d.rec_id JOIN groups g ON g.id = d.group_id
       WHERE d.user_id = $me AND d.opened_at IS NOT NULL ${groupFilter} ORDER BY d.day_key DESC, d.delivered_at DESC LIMIT 500`,
    )
    .all(params) as unknown as (DeliveryRow & { sender_id: string; to_user_id: string | null; album_id: string; group_name: string })[];
  for (const d of received) {
    if (opts.personId && d.sender_id !== opts.personId) continue;
    if (blocked.has(d.sender_id)) continue;
    const a = albumFromRow(db.prepare('SELECT * FROM albums WHERE id = ?').get(d.album_id) as unknown as AlbumRow);
    // What everyone else it went to gave it, held back by the same rule as the album's own page.
    const hidden = reviewsHiddenFrom(db, { id: d.rec_id, sender_id: d.sender_id, group_id: d.group_id }, userId);
    const theirs = (db.prepare('SELECT * FROM deliveries WHERE rec_id = ? AND user_id != ? ORDER BY day_key, delivered_at').all(d.rec_id, userId) as unknown as DeliveryRow[]).filter((o) => !blocked.has(o.user_id)).filter(reviewsReadableBy(db, d.group_id, userId));
    const others = hidden ? [] : theirs.filter((o) => o.rating !== null);
    items.push({
      recId: d.rec_id,
      direction: 'received',
      dayKey: d.day_key,
      groupId: d.group_id,
      groupName: d.group_name,
      album: { id: a.id, kind: a.kind, title: a.title, artist: a.artist, artworkUrl: a.artworkUrl, year: a.year },
      from: person(db, d.sender_id),
      to: onlyFor(db, { ...d, id: d.rec_id }),
      ratings: [{ who: person(db, userId), rating: usesRatings(db, d.group_id) ? d.rating : null, listened: !!d.listened_at, review: shelfReview(d, a.tracks) }],
      otherRatings: usesRatings(db, d.group_id) ? others.map((o) => ({ who: person(db, o.user_id), rating: o.rating as number, review: shelfReview(o, a.tracks) })) : [],
      ratingsOn: usesRatings(db, d.group_id),
      hiddenReviews: hidden ? hiddenReviewCount(theirs, userId, blocked) : 0,
      commentCount: commentCount(d.rec_id, d.group_id),
    });
  }
  const sent = db
    .prepare(
      `SELECT r.*, g.name AS group_name, (SELECT MIN(day_key) FROM deliveries WHERE rec_id = r.id) AS first_day FROM recs r JOIN groups g ON g.id = r.group_id
       WHERE r.sender_id = $me ${groupFilter} AND EXISTS (SELECT 1 FROM deliveries WHERE rec_id = r.id)
       ORDER BY first_day DESC LIMIT 500`,
    )
    .all(params) as unknown as (RecRow & { group_name: string; first_day: string })[];
  for (const r of sent) {
    const ds = db.prepare('SELECT * FROM deliveries WHERE rec_id = ? ORDER BY day_key').all(r.id) as unknown as DeliveryRow[];
    if (opts.personId && !ds.some((d) => d.user_id === opts.personId)) continue;
    const visibleDs = ds.filter((d) => !blocked.has(d.user_id)).filter(reviewsReadableBy(db, r.group_id, userId));
    const a = getAlbum(db, r.album_id);
    items.push({
      recId: r.id,
      direction: 'sent',
      dayKey: r.first_day,
      groupId: r.group_id,
      groupName: r.group_name,
      album: { id: a.id, kind: a.kind, title: a.title, artist: a.artist, artworkUrl: a.artworkUrl, year: a.year },
      from: person(db, userId),
      to: onlyFor(db, r),
      ratings: visibleDs.map((d) => ({ who: person(db, d.user_id), rating: usesRatings(db, r.group_id) ? d.rating : null, listened: !!d.listened_at, review: shelfReview(d, a.tracks) })),
      otherRatings: [],
      ratingsOn: usesRatings(db, r.group_id),
      hiddenReviews: 0,
      commentCount: commentCount(r.id, r.group_id),
    });
  }
  return items.sort((a, b) => ((a.dayKey ?? '') < (b.dayKey ?? '') ? 1 : (a.dayKey ?? '') > (b.dayKey ?? '') ? -1 : 0));
}
