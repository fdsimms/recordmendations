/**
 * What the owner does with a report, from the server's shell (server/scripts/moderate.ts): list the
 * open ones, take down what one points at, or remove the account of the person it's about. The terms
 * (public/terms.html) promise every report is looked at within 24 hours and acted on, and App Review
 * asks for that; group admins can only remove someone from their own group.
 */
import type { UserRow } from './auth.ts';
import { deleteAccount, renewInvite } from './actions.ts';
import { type DB, iso, tx } from './db.ts';

interface ReportRow {
  id: string;
  kind: string;
  target_id: string;
  subject_id: string | null;
  reason: string;
  details: string;
  excerpt: string;
  created_at: string;
  group_id: string | null;
}

export interface OpenReport {
  id: string;
  kind: string;
  reason: string;
  createdAt: string;
  /** The email of the person reported, while they still have an account. */
  about: string | null;
  group: string | null;
  excerpt: string;
  details: string;
}

export function openReports(db: DB): OpenReport[] {
  const rows = db
    .prepare(
      `SELECT r.*, u.email AS about, g.name AS group_name FROM reports r
       LEFT JOIN users u ON u.id = r.subject_id LEFT JOIN groups g ON g.id = r.group_id
       WHERE r.resolved_at IS NULL ORDER BY r.created_at, r.rowid`,
    )
    .all() as unknown as (ReportRow & { about: string | null; group_name: string | null })[];
  return rows.map((r) => ({ id: r.id, kind: r.kind, reason: r.reason, createdAt: r.created_at, about: r.about, group: r.group_name, excerpt: r.excerpt, details: r.details }));
}

function reportRow(db: DB, reportId: string): ReportRow {
  const r = db.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as ReportRow | undefined;
  if (!r) throw new Error(`There's no report with the id ${reportId}. "reports" lists the open ones.`);
  return r;
}

/** What `removeReported` would take down, in words. A report about a person has nothing to take down, and throws saying so. */
export function describeRemoval(db: DB, reportId: string): string {
  const r = reportRow(db, reportId);
  if (r.kind === 'comment') return db.prepare('SELECT 1 FROM comments WHERE id = ?').get(r.target_id) ? 'Delete the comment.' : 'The comment is already gone.';
  if (r.kind === 'rec') return "Clear the note, what it means to them and the favorite lines on the album they sent. The album itself stays.";
  if (r.kind === 'review') return 'Clear their note on the album, the submitted one and any draft.';
  throw new Error('A report about a person has nothing to take down. Use remove-account to remove them.');
}

/**
 * Takes down what a report points at, and marks it, and any other open report about the same thing,
 * handled. An album comes from the catalog, so for a sent album what's taken down is what its sender
 * wrote on it.
 */
export function removeReported(db: DB, reportId: string, now: Date) {
  const r = reportRow(db, reportId);
  describeRemoval(db, reportId); // throws for a report about a person
  if (r.kind === 'comment') db.prepare('DELETE FROM comments WHERE id = ?').run(r.target_id);
  else if (r.kind === 'rec') db.prepare("UPDATE recs SET note = '', meaning = '', favorite_lines = '{}' WHERE id = ?").run(r.target_id);
  else if (r.kind === 'review') {
    for (const d of db.prepare('SELECT id, draft FROM deliveries WHERE rec_id = ? AND user_id = ?').all(r.target_id, r.subject_id) as { id: string; draft: string | null }[]) {
      const draft = d.draft ? JSON.stringify({ ...(JSON.parse(d.draft) as object), note: '' }) : null;
      db.prepare("UPDATE deliveries SET review = '', draft = ? WHERE id = ?").run(draft, d.id);
    }
  }
  // A review report names the album, so whose note it was tells two people's notes on one album apart.
  db.prepare("UPDATE reports SET resolved_at = ? WHERE kind = ? AND target_id = ? AND (kind != 'review' OR subject_id IS ?) AND resolved_at IS NULL").run(iso(now), r.kind, r.target_id, r.subject_id);
}

/** The account a report is about, or one found by email, for `removeAccount`. */
export function accountFor(db: DB, reportIdOrEmail: string): UserRow {
  const byEmail = db.prepare('SELECT * FROM users WHERE email = ? COLLATE NOCASE').get(reportIdOrEmail.trim()) as UserRow | undefined;
  if (byEmail) return byEmail;
  const r = db.prepare('SELECT subject_id FROM reports WHERE id = ?').get(reportIdOrEmail) as { subject_id: string | null } | undefined;
  if (!r) throw new Error(`No report has the id ${reportIdOrEmail}, and nobody has signed up with that email.`);
  const user = r.subject_id ? (db.prepare('SELECT * FROM users WHERE id = ?').get(r.subject_id) as UserRow | undefined) : undefined;
  if (!user) throw new Error('The person that report is about has already deleted their account, or been removed.');
  return user;
}

/**
 * Removes an account exactly as Delete my account does (everything they wrote and sent goes, for
 * everyone), and marks every open report about them handled. Every club they were in, or had left,
 * gets a new invite code, so a link they still have doesn't let them back in with another email.
 */
export function removeAccount(db: DB, user: UserRow, now: Date) {
  tx(db, () => {
    const clubs = db.prepare('SELECT group_id FROM members WHERE user_id = $id UNION SELECT group_id FROM departures WHERE user_id = $id').all({ $id: user.id }) as { group_id: string }[];
    db.prepare('UPDATE reports SET resolved_at = ? WHERE subject_id = ? AND resolved_at IS NULL').run(iso(now), user.id);
    deleteAccount(db, user);
    for (const { group_id } of clubs) renewInvite(db, group_id);
  });
}
