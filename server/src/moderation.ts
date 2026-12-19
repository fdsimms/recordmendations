/**
 * Blocking and reporting. Blocking is one-way and silent: what the blocked person writes and sends
 * disappears for the person who blocked them, and they aren't told. Everything that shows or delivers
 * someone else's words or albums to a viewer goes through `blockedBy` (or `NOT_BLOCKED_SQL`), so a
 * new view needs a case in server/test/moderation.test.ts.
 */
import { REPORT_DETAILS_MAX, REPORT_KINDS, REPORT_REASONS, type GroupReport, type Person, type ReportKind, type ReportReason } from '../../shared/types.ts';
import type { UserRow } from './auth.ts';
import { isAdmin } from './views.ts';
import type { Ctx } from './context.ts';
import { type DB, iso, newId } from './db.ts';
import { HttpError, notFound } from './errors.ts';
import { hasBlocked } from './blocks.ts';
import { avatarOf, canSeeRec, displayName, recRow } from './views.ts';

/** People who share a group, which is the only way to meet someone to block or report. */
function sharesGroup(db: DB, a: string, b: string): boolean {
  return !!db.prepare('SELECT 1 FROM members x JOIN members y ON y.group_id = x.group_id WHERE x.user_id = ? AND y.user_id = ?').get(a, b);
}

export function blockedPeople(db: DB, userId: string): Person[] {
  return (
    db
      .prepare('SELECT u.id, u.name, u.email, u.avatar_color, u.avatar_emoji FROM blocks b JOIN users u ON u.id = b.blocked_id WHERE b.blocker_id = ? ORDER BY b.created_at, b.rowid')
      .all(userId) as { id: string; name: string | null; email: string; avatar_color: string | null; avatar_emoji: string | null }[]
  ).map((u) => ({ id: u.id, name: displayName(u), avatar: avatarOf(u) }));
}

export function blockUser(db: DB, user: UserRow, targetId: string, now: Date) {
  if (targetId === user.id) throw new HttpError(400, "You can't block yourself.");
  // Someone they've already blocked stays blocked even after the two stop sharing a group.
  if (!hasBlocked(db, user.id, targetId) && !sharesGroup(db, user.id, targetId)) throw notFound('That person');
  db.prepare('INSERT OR IGNORE INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)').run(user.id, targetId, iso(now));
}

export function unblockUser(db: DB, user: UserRow, targetId: string) {
  db.prepare('DELETE FROM blocks WHERE blocker_id = ? AND blocked_id = ?').run(user.id, targetId);
}

/** A report as sent: `kind`, `id` (the comment, album or person), `userId` (for a `review`: whose note), `reason`, `details`. Each is checked in `reportContent`. */
export type ReportInput = Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

/**
 * Saves a report and emails it to REPORTS_EMAIL. The reporter must be able to see what they report,
 * so a report can't be used to find out about an album that hasn't reached them.
 */
export async function reportContent(ctx: Ctx, user: UserRow, input: ReportInput) {
  const { db } = ctx;
  if (!REPORT_KINDS.includes(input.kind as ReportKind)) throw new HttpError(400, 'Pick what to report.');
  const kind = input.kind as ReportKind;
  const reason = REPORT_REASONS.find((r) => r.value === input.reason);
  if (!reason) throw new HttpError(400, 'Pick a reason.');
  const details = str(input.details).slice(0, REPORT_DETAILS_MAX);
  const id = str(input.id);

  let subjectId: string | null = null;
  let excerpt = '';
  let where = '';
  let groupId: string | null = null;
  if (kind === 'person') {
    // The group they were reported from, when the app says and both are in it; otherwise one they share.
    const asked = str(input.groupId);
    const shared = (db.prepare('SELECT x.group_id FROM members x JOIN members y ON y.group_id = x.group_id WHERE x.user_id = ? AND y.user_id = ? ORDER BY x.group_id').all(user.id, id) as { group_id: string }[]).map((r) => r.group_id);
    if (!shared.length) throw notFound('That person');
    groupId = shared.includes(asked) ? asked : shared[0];
    subjectId = id;
  } else if (kind === 'comment') {
    const c = db.prepare('SELECT user_id, rec_id, body FROM comments WHERE id = ?').get(id) as { user_id: string; rec_id: string; body: string } | undefined;
    const rec = c && recRow(db, c.rec_id);
    if (!c || !rec || !canSeeRec(db, rec, user.id)) throw notFound('That comment');
    subjectId = c.user_id;
    groupId = rec.group_id;
    excerpt = c.body;
    where = `/rec/${c.rec_id}`;
  } else {
    const rec = recRow(db, id);
    if (!rec || !canSeeRec(db, rec, user.id)) throw notFound('That album');
    where = `/rec/${rec.id}`;
    groupId = rec.group_id;
    if (kind === 'rec') {
      subjectId = rec.sender_id;
      excerpt = [rec.note, rec.meaning].filter(Boolean).join('\n');
    } else {
      const d = db.prepare('SELECT user_id, review FROM deliveries WHERE rec_id = ? AND user_id = ?').get(rec.id, str(input.userId)) as { user_id: string; review: string } | undefined;
      if (!d) throw notFound('That note');
      subjectId = d.user_id;
      excerpt = d.review;
    }
  }
  if (subjectId === user.id) throw new HttpError(400, "You can't report yourself.");

  const now = ctx.now();
  const reportId = newId();
  db.prepare('INSERT INTO reports (id, reporter_id, subject_id, kind, target_id, reason, details, excerpt, created_at, group_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    reportId,
    user.id,
    subjectId,
    kind,
    id,
    reason.value satisfies ReportReason,
    details,
    excerpt,
    iso(now),
    groupId,
  );
  if (!ctx.reportsTo) return;
  const subject = subjectId ? (db.prepare('SELECT name, email FROM users WHERE id = ?').get(subjectId) as { name: string | null; email: string } | undefined) : undefined;
  try {
    await ctx.mailer.send({
      to: ctx.reportsTo,
      subject: `Report: ${reason.label} (${kind})`,
      text: [
        `${displayName(user)} <${user.email}> reported a ${kind}.`,
        `Reason: ${reason.label}`,
        details ? `Details: ${details}` : '',
        subject ? `About: ${displayName(subject)} <${subject.email}>` : '',
        excerpt ? `What they wrote:\n${excerpt}` : '',
        where ? `Where: ${ctx.webUrl.replace(/\/$/, '')}${where}` : '',
        // The commands for acting on it (server/scripts/moderate.ts); each says what it would do until rerun with --yes.
        kind === 'person' ? '' : `To take it down: fly ssh console -C 'node server/scripts/moderate.ts remove ${reportId}'`,
        subject ? `To remove their account: fly ssh console -C 'node server/scripts/moderate.ts remove-account ${reportId}'` : '',
      ]
        .filter(Boolean)
        .join('\n\n'),
    });
  } catch (e) {
    // The report is saved either way; a mail failure shouldn't tell the reporter it didn't go through.
    console.error('report email failed', e);
  }
}

/**
 * The open reports for a group, for its admins. The reporter is left out, and so is anything about
 * the admin looking (they can't review a report about themselves; it still reaches the owner's email).
 */
export function groupReports(db: DB, user: UserRow, groupId: string): GroupReport[] {
  if (!isAdmin(db, groupId, user.id)) throw new HttpError(403, "Only the club's admins can see reports.");
  const rows = db
    .prepare(
      `SELECT id, kind, reason, details, excerpt, subject_id, created_at, target_id FROM reports
       WHERE group_id = ? AND resolved_at IS NULL AND (subject_id IS NULL OR subject_id != ?) ORDER BY created_at DESC LIMIT 50`,
    )
    .all(groupId, user.id) as { id: string; kind: ReportKind; reason: ReportReason; details: string; excerpt: string; subject_id: string | null; created_at: string; target_id: string }[];
  return rows.map((r) => {
    const u = r.subject_id ? (db.prepare('SELECT id, name, email, avatar_color, avatar_emoji FROM users WHERE id = ?').get(r.subject_id) as { id: string; name: string | null; email: string; avatar_color: string | null; avatar_emoji: string | null } | undefined) : undefined;
    return {
      id: r.id,
      kind: r.kind,
      reason: r.reason,
      details: r.details,
      excerpt: r.excerpt,
      about: u ? { id: u.id, name: displayName(u), avatar: avatarOf(u) } : null,
      createdAt: r.created_at,
      recId: r.kind === 'rec' || r.kind === 'review' ? r.target_id : null,
    };
  });
}

export function resolveReport(db: DB, user: UserRow, groupId: string, reportId: string, now: Date) {
  if (!isAdmin(db, groupId, user.id)) throw new HttpError(403, "Only the club's admins can handle reports.");
  const res = db.prepare('UPDATE reports SET resolved_at = ? WHERE id = ? AND group_id = ? AND resolved_at IS NULL').run(iso(now), reportId, groupId);
  if (!res.changes) throw notFound('That report');
}
