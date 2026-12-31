/**
 * The daily drop. Each member gets at most one album a day in each group, at their own drop hour
 * (shared/day.ts). `deliverDue` is the one place a delivery is made; the minute timer, opening the
 * app and queueing an album all call it, so whichever comes first wins and the rest find the day
 * already taken (the deliveries_one_a_day index makes that hold even if two race).
 *
 * An album only arrives during the drop window, the first 11 hours after someone's drop hour (7 AM
 * to 6 PM by default). An album queued in the evening for someone who has nothing yet today waits
 * for the morning, instead of landing at 10 PM and leaving the next day empty. The exception is someone
 * who has just joined: if an album is waiting for them it arrives then, whatever the hour, so the first
 * thing they see isn't an empty page.
 *
 * Where everyone gets their own picks, one that hasn't been listened to holds back the next (`heldPick`):
 * it stays on Today, and the next one comes the day after they listen. Where everyone gets the same pick
 * the days keep going, so nobody falls out of step, and the unheard ones stack up on Today instead.
 * (The owner's choice, 31 December 2026, over delivering daily and only making the unheard ones easier to see.)
 *
 * Someone new starts where the others are, not at the beginning: a pick for everyone that started going out
 * before they joined isn't lined up for them (`startedBeforeJoinSql`). If nothing is waiting when they join,
 * the latest of those is their welcome album (`latestFor`).
 */
import { hasBlocked, notBlockedSql, recNotBlockedSql } from './blocks.ts';
import { albumDayKey, isDropDay, wallClock, type Cadence } from '../../shared/day.ts';
import { aNoun, kindNoun, type GroupMode } from '../../shared/types.ts';
import { pickNextRec, type PendingRec } from '../../shared/rotation.ts';
import { defaultPodcastService, episodeLinkFor, linkFor, PODCAST_SERVICE_NAMES, SERVICE_NAMES, webItemAction, type PodcastService, type Service } from '../../shared/links.ts';
import type { Ctx } from './context.ts';
import { type DB, iso, newId } from './db.ts';
import type { UserRow } from './auth.ts';
import { getAlbum } from './albums.ts';
import { pushTo } from './push.ts';
import { layout, sendLater } from './mail.ts';

const STOP_EMAILS = 'To stop these emails, turn off "Email me when one arrives" in the app\'s Settings.';

export const DROP_WINDOW_HOURS = 11;

export function inDropWindow(now: Date, timeZone: string, dropHour: number): boolean {
  const h = wallClock(now, timeZone).hour;
  return (h - dropHour + 24) % 24 < DROP_WINDOW_HOURS;
}

/** Whether someone's chance to get an album club's pick for `dayKey` has gone: that day's drop window closed for them, or their day moved on. */
export function clubDayOver(now: Date, user: { time_zone: string; drop_hour: number }, dayKey: string): boolean {
  const today = albumDayKey(now, user.time_zone, user.drop_hour);
  return today > dayKey || (today === dayKey && !inDropWindow(now, user.time_zone, user.drop_hour));
}

/**
 * Whether a pick for everyone had reached someone before this member joined, so the others have moved past it.
 * For a WHERE; `rec` is the recs row's alias and `user` is SQL for the member's id.
 */
export const startedBeforeJoinSql = (rec: string, user: string) =>
  `(${rec}.to_user_id IS NULL AND EXISTS (SELECT 1 FROM deliveries f JOIN members j ON j.group_id = ${rec}.group_id AND j.user_id = ${user}
     WHERE f.rec_id = ${rec}.id AND f.delivered_at < j.joined_at))`;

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
             WHERE d2.user_id = ? AND d2.group_id = r.group_id AND r2.album_id = r.album_id)
           AND ${notBlockedSql('r.sender_id', '?')}
           AND NOT ${startedBeforeJoinSql('r', '?')}`,
      )
      .all(groupId, userId, userId, userId, userId, userId, userId) as unknown as PendingRec[]
  );
}

export function memberOrder(db: DB, groupId: string): string[] {
  return (db.prepare('SELECT user_id FROM members WHERE group_id = ? ORDER BY joined_at, rowid').all(groupId) as { user_id: string }[]).map((r) => r.user_id);
}

export interface GroupSettings {
  mode: GroupMode;
  cadence: Cadence;
  weekly_day: number;
  paused: number;
}

export function groupSettings(db: DB, groupId: string): GroupSettings | undefined {
  return db.prepare('SELECT mode, cadence, weekly_day, paused FROM groups WHERE id = ?').get(groupId) as GroupSettings | undefined;
}

/** Whether a club has already had a rec's album as a day's pick, for use in a WHERE. `rec` is the recs row's alias. */
const clubHadAlbumSql = (rec: string) =>
  `EXISTS (SELECT 1 FROM club_days had JOIN recs hr ON hr.id = had.rec_id WHERE had.group_id = ${rec}.group_id AND hr.album_id = ${rec}.album_id)`;

/**
 * The day a club had an album as its pick, and whether `viewer` may be told. While that pick is still on its
 * way to them (it goes out in each time zone's own morning), or there and still wrapped, it's a surprise, so
 * nothing they see or are told can depend on it: they may line the same album up, and it leaves their queue
 * once they've opened theirs.
 */
export function clubHadAlbum(db: DB, groupId: string, albumId: string, viewer: string, now: Date): { dayKey: string; known: boolean } | null {
  const days = db
    .prepare('SELECT c.day_key, c.rec_id, r.sender_id FROM club_days c JOIN recs r ON r.id = c.rec_id WHERE c.group_id = ? AND r.album_id = ? ORDER BY c.day_key')
    .all(groupId, albumId) as { day_key: string; rec_id: string; sender_id: string }[];
  if (!days.length) return null;
  const me = db.prepare('SELECT time_zone, drop_hour FROM users WHERE id = ?').get(viewer) as { time_zone: string; drop_hour: number };
  const known = days.find((d) => {
    if (d.sender_id === viewer) return true;
    const theirs = db.prepare('SELECT opened_at FROM deliveries WHERE rec_id = ? AND user_id = ?').get(d.rec_id, viewer) as { opened_at: string | null } | undefined;
    return theirs ? theirs.opened_at !== null : clubDayOver(now, me, d.day_key);
  });
  return { dayKey: (known ?? days[0]).day_key, known: !!known };
}

/**
 * Whether a day's club pick can still reach everyone it's for. Once the day is over for anyone but
 * its sender, choosing it would leave that person without it for good, so it waits for the next
 * album day instead: an evening pick goes to every time zone in the morning. So is a day someone has already
 * had an album on, from before everyone got the same pick or finishing the old way (`finishesFor`): they get
 * one a day, and it would pass them by.
 */
export function clubDayOpen(db: DB, groupId: string, dayKey: string, senderId: string, now: Date): boolean {
  const others = db
    .prepare('SELECT u.id, u.time_zone, u.drop_hour FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.user_id != ?')
    .all(groupId, senderId) as { id: string; time_zone: string; drop_hour: number }[];
  const had = db.prepare('SELECT 1 FROM deliveries WHERE group_id = ? AND user_id = ? AND day_key = ? AND imported = 0');
  return !others.some((u) => (clubDayOver(now, u, dayKey) || had.get(groupId, u.id, dayKey)) && !hasBlocked(db, u.id, senderId));
}

/**
 * Whether an album club's rec was picked for one person and others would get it too: it was lined up before
 * everyone got the same pick. For a WHERE; `rec` is the recs row's alias.
 */
const forOneSql = (rec: string) =>
  `(${rec}.to_user_id IS NOT NULL AND EXISTS (SELECT 1 FROM members o WHERE o.group_id = ${rec}.group_id AND o.user_id NOT IN (${rec}.sender_id, ${rec}.to_user_id)))`;

/**
 * Whether a rec is held back: lined up for one person, in a club where everyone now gets the same pick. The
 * note with it was written for that person, so it goes to nobody until its sender sends it to everyone
 * (`editRec` with no `toUserId`) or the club goes back to everyone getting their own.
 */
export function isHeld(db: DB, recId: string): boolean {
  return !!db
    .prepare(
      `SELECT 1 FROM recs r JOIN groups g ON g.id = r.group_id
       WHERE r.id = ? AND g.mode = 'club' AND r.withdrawn_at IS NULL AND ${forOneSql('r')}
         AND NOT EXISTS (SELECT 1 FROM club_days c WHERE c.rec_id = r.id)
         AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.rec_id = r.id)`,
    )
    .get(recId);
}

/**
 * Whether an album club's rec is still for someone the old way: it was for everyone, and had reached only some
 * of them when everyone began getting the same pick. It's never the club's pick (`clubPending`), so whoever was
 * in the group when it first went out gets it on a day the club has nothing for them. Someone who joined after
 * that doesn't, as they don't get the picks the club had before them.
 */
export function finishesFor(db: DB, recId: string, userId: string): boolean {
  return !!db
    .prepare(
      `SELECT 1 FROM recs r JOIN members m ON m.group_id = r.group_id AND m.user_id = ?
       WHERE r.id = ? AND r.to_user_id IS NULL AND NOT EXISTS (SELECT 1 FROM club_days c WHERE c.rec_id = r.id)
         AND m.joined_at <= (SELECT MIN(d.delivered_at) FROM deliveries d WHERE d.rec_id = r.id)`,
    )
    .get(userId, recId);
}

/**
 * An album club's recs still waiting for a turn: never picked, never delivered (a rec that started
 * going out before the group became a club finishes the old way, `finishesFor`), from someone still in the group,
 * not held back for one person (`isHeld`), and not an album the club already had (two people can line up the same one without knowing).
 */
export function clubPending(db: DB, groupId: string): PendingRec[] {
  return db
    .prepare(
      `SELECT r.id AS recId, r.sender_id AS senderId, r.position, r.created_at AS createdAt
       FROM recs r
       WHERE r.group_id = ? AND r.withdrawn_at IS NULL
         AND r.sender_id IN (SELECT user_id FROM members WHERE group_id = r.group_id)
         AND NOT EXISTS (SELECT 1 FROM club_days c WHERE c.rec_id = r.id)
         AND NOT EXISTS (SELECT 1 FROM deliveries d WHERE d.rec_id = r.id)
         AND NOT ${forOneSql('r')}
         AND NOT ${clubHadAlbumSql('r')}`,
    )
    .all(groupId) as unknown as PendingRec[];
}

/**
 * An album club's pick for one album day, choosing it the first time anyone's day comes round:
 * members take turns (whoever picked least recently first, as `pickNextRec` does for senders), and
 * someone with nothing lined up is skipped. Everyone whose day it is, in any time zone, gets the same
 * one, so none is chosen once the day is over for someone it's for (clubDayOpen).
 */
export function clubPick(db: DB, groupId: string, dayKey: string, now: Date): string | null {
  const existing = db.prepare('SELECT rec_id FROM club_days WHERE group_id = ? AND day_key = ?').get(groupId, dayKey) as { rec_id: string } | undefined;
  if (existing) return existing.rec_id;
  const last = new Map(
    (
      db
        .prepare('SELECT r.sender_id AS sender, MAX(c.day_key) AS at FROM club_days c JOIN recs r ON r.id = c.rec_id WHERE c.group_id = ? GROUP BY r.sender_id')
        .all(groupId) as { sender: string; at: string }[]
    ).map((r) => [r.sender, r.at]),
  );
  const next = pickNextRec(clubPending(db, groupId), last, memberOrder(db, groupId));
  if (!next || !clubDayOpen(db, groupId, dayKey, next.senderId, now)) return null;
  db.prepare('INSERT OR IGNORE INTO club_days (group_id, day_key, rec_id) VALUES (?, ?, ?)').run(groupId, dayKey, next.recId);
  return (db.prepare('SELECT rec_id FROM club_days WHERE group_id = ? AND day_key = ?').get(groupId, dayKey) as { rec_id: string }).rec_id;
}

/** The day's club pick, when it's one this member gets. */
function clubPickFor(db: DB, groupId: string, userId: string, dayKey: string, now: Date): string | null {
  const pick = clubPick(db, groupId, dayKey, now);
  if (!pick) return null;
  const { sender_id: pickedBy, to_user_id: only, withdrawn_at: withdrawn } = db.prepare('SELECT sender_id, to_user_id, withdrawn_at FROM recs WHERE id = ?').get(pick) as {
    sender_id: string;
    to_user_id: string | null;
    withdrawn_at: string | null;
  };
  // Its sender stopped it partway round: whoever has it keeps it, and nobody else gets it.
  if (withdrawn) return null;
  // Chosen while its person was the only one to get it, and someone joined since: it's still for that person.
  if (only && only !== userId) return null;
  // The picker knows what they picked: today, the club album is theirs to hear about, not to get.
  // Someone they blocked picked it: they don't get it, and the others still do.
  if (pickedBy === userId || hasBlocked(db, userId, pickedBy)) return null;
  if (db.prepare('SELECT 1 FROM deliveries WHERE rec_id = ? AND user_id = ?').get(pick, userId)) return null;
  return pick;
}

/** The next rec lined up for someone, its senders taking turns: whoever's reached them least recently goes first. */
function nextFor(db: DB, groupId: string, userId: string, order: string[], only: (recId: string) => boolean = () => true): string | null {
  const last = new Map(
    (
      db
        .prepare(
          `SELECT r.sender_id AS sender, MAX(d.delivered_at) AS at FROM deliveries d JOIN recs r ON r.id = d.rec_id
           WHERE d.group_id = ? AND d.user_id = ? GROUP BY r.sender_id`,
        )
        .all(groupId, userId) as { sender: string; at: string }[]
    ).map((r) => [r.sender, r.at]),
  );
  return pickNextRec(pendingFor(db, groupId, userId).filter((p) => only(p.recId)), last, order)?.recId ?? null;
}

/** The pick for everyone that most recently started going out, of those a newcomer can have: their welcome album. */
function latestFor(db: DB, groupId: string, userId: string): string | null {
  const row = db
    .prepare(
      `SELECT r.id FROM recs r JOIN deliveries d ON d.rec_id = r.id
       WHERE r.group_id = ? AND r.to_user_id IS NULL AND r.sender_id != ? AND r.withdrawn_at IS NULL
         AND r.sender_id IN (SELECT user_id FROM members WHERE group_id = r.group_id)
         AND NOT EXISTS (
           SELECT 1 FROM deliveries d2 JOIN recs r2 ON r2.id = d2.rec_id
           WHERE d2.user_id = ? AND d2.group_id = r.group_id AND r2.album_id = r.album_id)
         AND ${notBlockedSql('r.sender_id', '?')}
       GROUP BY r.id ORDER BY MIN(d.delivered_at) DESC LIMIT 1`,
    )
    .get(groupId, userId, userId, userId) as { id: string } | undefined;
  return row?.id ?? null;
}

/**
 * The pick that's holding back someone's next one in a group where everyone gets their own: their latest, from
 * before `dayKey`, not listened to yet, or listened to only today (it stays on Today until tomorrow, and the
 * next one comes then). Only the latest counts, so older unheard ones don't hold anything back.
 */
export function heldPick(db: DB, groupId: string, user: Pick<UserRow, 'id' | 'time_zone' | 'drop_hour'>, dayKey: string): string | null {
  if (groupSettings(db, groupId)?.mode === 'club') return null;
  const d = db
    .prepare(
      `SELECT id, day_key, listened_at, ${recNotBlockedSql('rec_id', '?')} AS shown FROM deliveries
       WHERE group_id = ? AND user_id = ? AND imported = 0 ORDER BY day_key DESC, delivered_at DESC LIMIT 1`,
    )
    .get(user.id, groupId, user.id) as { id: string; day_key: string; listened_at: string | null; shown: number } | undefined;
  if (!d || !d.shown || d.day_key >= dayKey) return null;
  return !d.listened_at || albumDayKey(new Date(d.listened_at), user.time_zone, user.drop_hour) >= dayKey ? d.id : null;
}

/**
 * Makes today's delivery for one member of one group if it's due and something is waiting. Returns its id.
 * `justJoined` lets a newcomer's first one arrive outside the drop window. Not where everyone gets the same
 * pick: its hour is the whole club's, and choosing one late would use up a day the others are finished with.
 * Elsewhere, a newcomer with nothing waiting gets the welcome album (`latestFor`), even between album days:
 * this is their one chance at it, and in a weekly club it's still the one the others are on.
 */
export function deliverDue(db: DB, groupId: string, user: UserRow, now: Date, { justJoined = false } = {}): string | null {
  const open = inDropWindow(now, user.time_zone, user.drop_hour);
  if (!open && !justJoined) return null;
  const dayKey = albumDayKey(now, user.time_zone, user.drop_hour);
  const settings = groupSettings(db, groupId);
  // A paused club sends nothing and passes no turn: its queue is exactly as it was when it resumes.
  if (!settings || settings.paused) return null;
  const dropDay = isDropDay(dayKey, settings.cadence, settings.weekly_day);
  const welcome = justJoined && settings.mode !== 'club';
  if (!dropDay && !welcome) return null;
  if (!open && settings.mode === 'club') return null;
  const taken = db.prepare('SELECT 1 FROM deliveries WHERE group_id = ? AND user_id = ? AND day_key = ? AND imported = 0').get(groupId, user.id, dayKey);
  if (taken || heldPick(db, groupId, user, dayKey)) return null;
  const order = memberOrder(db, groupId);
  if (!order.includes(user.id)) return null;

  const recId =
    settings.mode === 'club'
      ? (clubPickFor(db, groupId, user.id, dayKey, now) ?? nextFor(db, groupId, user.id, order, (id) => finishesFor(db, id, user.id)))
      : welcome && !pendingFor(db, groupId, user.id).length
        ? latestFor(db, groupId, user.id)
        : dropDay
          ? nextFor(db, groupId, user.id, order)
          : null;
  if (!recId) return null;
  const id = newId();
  const res = db
    .prepare('INSERT OR IGNORE INTO deliveries (id, rec_id, group_id, user_id, day_key, delivered_at, opened_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    // It arrives wrapped, or already open for someone who has wrapping turned off.
    .run(id, recId, groupId, user.id, dayKey, iso(now), user.wrap_picks ? null : iso(now));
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
        `SELECT d.id, d.rec_id, d.user_id, d.notified_at, d.opened_at, r.album_id, r.note, s.name AS sender_name, g.name AS group_name,
                -- The club's pick for that day: one finishing the old way (finishesFor) didn't go to everyone.
                EXISTS (SELECT 1 FROM club_days c WHERE c.rec_id = d.rec_id AND c.day_key = d.day_key) AS club,
                (SELECT COUNT(*) FROM members WHERE group_id = d.group_id) AS member_count
         FROM deliveries d JOIN recs r ON r.id = d.rec_id JOIN users s ON s.id = r.sender_id JOIN groups g ON g.id = d.group_id
         WHERE d.id = ?`,
      )
      .get(id) as
      | { id: string; rec_id: string; user_id: string; notified_at: string | null; opened_at: string | null; album_id: string; note: string; sender_name: string | null; group_name: string; club: number; member_count: number }
      | undefined;
    if (!d || d.notified_at) continue;
    ctx.db.prepare('UPDATE deliveries SET notified_at = ? WHERE id = ?').run(iso(ctx.now()), id);
    if (d.user_id === quietFor) continue;
    const user = ctx.db.prepare('SELECT * FROM users WHERE id = ?').get(d.user_id) as unknown as UserRow;
    const album = getAlbum(ctx.db, d.album_id);
    const sender = d.sender_name ?? 'Someone';
    const club = !!d.club;
    const where = d.member_count > 2 ? ` in ${d.group_name}` : '';
    const episode = album.kind === 'episode';
    const web = album.kind === 'video' || album.kind === 'mix';
    const noun = kindNoun(album.kind);
    // Nothing that reaches them outside the app names a pick they haven't opened.
    const wrapped = d.opened_at === null;
    const what = album.kind === 'album' ? `${album.title} by ${album.artist}` : `${album.title}, from ${album.artist}`;
    if (user.push_drops) {
      await pushTo(ctx.db, ctx.pusher, user.id, {
        title: club ? `Today's ${noun} in ${d.group_name}: ${sender}'s pick` : `Today's ${noun} from ${sender}${where}`,
        body: wrapped ? (d.note ? `"${d.note}"` : 'Open it to see what it is.') : `${what}${d.note ? `: "${d.note}"` : ''}`,
        data: { path: `/rec/${d.rec_id}` },
      });
    }
    if (user.email_drops && wrapped) {
      const appUrl = `${ctx.webUrl}rec/${d.rec_id}`;
      const lines = [
        club ? `Today's ${noun} in ${d.group_name} is ${sender}'s pick. Everyone in the club got it today.` : `${sender} picked ${aNoun(album.kind)} for you today${where}.`,
        ...(d.note ? [`"${d.note}"`] : []),
        "It's wrapped. Open it in Recordmendations to see what it is.",
      ];
      sendLater(ctx.mailer, 'drop', {
        to: user.email,
        subject: club ? `Today's ${noun} in ${d.group_name} is here` : `Today's ${noun} from ${sender} is here`,
        text: `${lines.join('\n\n')}\n\nOpen it: ${appUrl}\n\n${STOP_EMAILS}`,
        html: layout({ heading: club ? `${sender}'s pick is here` : `From ${sender}`, lines, button: { label: 'Open it', url: appUrl }, footer: STOP_EMAILS }),
      });
    } else if (user.email_drops) {
      const podcastService = (user.podcast_service as PodcastService | null) ?? defaultPodcastService(user.service as Service);
      const open: { url: string; showOnly?: boolean; hint?: string } = web ? { url: album.links.other ?? '', showOnly: false } : episode ? episodeLinkFor(podcastService, album) : linkFor(user.service as Service, album);
      const appName = episode ? PODCAST_SERVICE_NAMES[podcastService] : SERVICE_NAMES[user.service as Service];
      const action = web ? webItemAction(album.kind as 'video' | 'mix', open.url) : `${open.showOnly ? 'Open the show' : 'Open it'} in ${appName}`;
      const appUrl = `${ctx.webUrl}rec/${d.rec_id}`;
      const lines = [
        club
          ? `Today's ${noun} in ${d.group_name} is ${sender}'s pick: ${what}. Everyone in the club got it today.`
          : `${sender} picked ${what} for you today${where}.`,
      ];
      if (d.note) lines.push(`"${d.note}"`);
      lines.push(`${action}: ${open.url}`);
      if (open.hint) lines.push(open.hint);
      // Any device can play an episode's audio file, app or no app.
      if (episode && album.links.audio) lines.push(`Or play it in your browser: ${album.links.audio}`);
      sendLater(ctx.mailer, 'drop', {
        to: user.email,
        subject: `Today's ${noun}: ${what}`,
        text: `${lines.join('\n\n')}\n\nRate it and leave a note: ${appUrl}\n\n${STOP_EMAILS}`,
        html: layout({
          heading: `${album.title}`,
          lines: [album.kind === 'album' ? `by ${album.artist}` : `from ${album.artist}`, ...lines.slice(0, d.note ? 2 : 1), ...(open.hint ? [open.hint] : []), ...(episode && album.links.audio ? [`Or play it in your browser: ${album.links.audio}`] : [])],
          image: album.artworkUrl,
          button: { label: web ? action : `${open.showOnly ? 'Open the show' : 'Open'} in ${appName}`, url: open.url },
          footer: `Rate it and leave a note at ${appUrl}. ${STOP_EMAILS}`,
        }),
      });
    }
  }
}
