import { describe, expect, it } from 'vitest';
import { accountFor, describeRemoval, openReports, removeAccount, removeReported } from '../src/takedown.ts';
import { setup } from './helpers.ts';

/** Ana sends Ben an album with a note; Ben comments on it and writes a review. Cy is in the group too. */
async function reported() {
  const t = setup();
  const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
  const g = await t.group('Friends', [a, b, c]);
  const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000'), note: 'Ana wrote this', favoriteTracks: ['1-1'], favoriteLines: { '1-1': 'A line' } })).body.id as string;
  const cm = (await t.call('POST', `/recs/${rec}/comments`, b.session, { body: 'Ben was nasty' })).body.comments[0].id as string;
  const delivery = (t.db.prepare('SELECT id FROM deliveries WHERE rec_id = ? AND user_id = ?').get(rec, b.id) as { id: string }).id;
  await t.call('PATCH', `/deliveries/${delivery}`, b.session, { note: 'Ben was nasty again', submit: true });
  const report = async (who: { session: string }, input: object) => {
    expect((await t.call('POST', '/reports', who.session, { reason: 'harassment', ...input })).status).toBe(200);
    return (t.db.prepare('SELECT id FROM reports ORDER BY rowid DESC LIMIT 1').get() as { id: string }).id;
  };
  return { t, a, b, c, g, rec, cm, delivery, report };
}

const comments = (t: ReturnType<typeof setup>, rec: string) => t.db.prepare('SELECT id FROM comments WHERE rec_id = ?').all(rec);
const isOpen = (t: ReturnType<typeof setup>, id: string) => !(t.db.prepare('SELECT resolved_at FROM reports WHERE id = ?').get(id) as { resolved_at: string | null }).resolved_at;

describe('taking down what a report points at', () => {
  it('deletes a reported comment, and marks every open report about it handled', async () => {
    const { t, a, c, rec, cm, report } = await reported();
    const first = await report(a, { kind: 'comment', id: cm });
    const second = await report(c, { kind: 'comment', id: cm });
    expect(openReports(t.db).map((r) => r.id)).toEqual([first, second]);
    expect(openReports(t.db)[0]).toMatchObject({ kind: 'comment', about: 'ben@example.com', group: 'Friends', excerpt: 'Ben was nasty' });

    expect(describeRemoval(t.db, first)).toBe('Delete the comment.');
    removeReported(t.db, first, t.clock.now());
    expect(comments(t, rec)).toEqual([]);
    expect(isOpen(t, first) || isOpen(t, second)).toBe(false);
    expect(describeRemoval(t.db, first)).toBe('The comment is already gone.');
  });

  it("clears what a sender wrote on a reported album, and leaves the album and its comments", async () => {
    const { t, b, rec, report } = await reported();
    const id = await report(b, { kind: 'rec', id: rec });
    removeReported(t.db, id, t.clock.now());
    expect(t.db.prepare('SELECT note, meaning, favorite_lines FROM recs WHERE id = ?').get(rec)).toEqual({ note: '', meaning: '', favorite_lines: '{}' });
    expect(comments(t, rec)).toHaveLength(1);
  });

  it("clears only the reported person's note on an album, submitted and draft alike", async () => {
    const { t, a, b, c, rec, delivery, report } = await reported();
    // Cy has a note on it too, and someone has reported that one: it stays, and so does its report.
    const cyDelivery = (t.db.prepare('SELECT id FROM deliveries WHERE rec_id = ? AND user_id = ?').get(rec, c.id) as { id: string }).id;
    await t.call('PATCH', `/deliveries/${cyDelivery}`, c.session, { note: 'Cy liked it', submit: true });
    const cyReport = await report(b, { kind: 'review', id: rec, userId: c.id });
    await t.call('PATCH', `/deliveries/${delivery}`, b.session, { note: 'A draft, also nasty' });

    const id = await report(a, { kind: 'review', id: rec, userId: b.id });
    removeReported(t.db, id, t.clock.now());
    const d = t.db.prepare('SELECT review, draft FROM deliveries WHERE id = ?').get(delivery) as { review: string; draft: string | null };
    expect(d.review).toBe('');
    expect(d.draft === null || JSON.parse(d.draft).note === '').toBe(true);
    expect((t.db.prepare('SELECT review FROM deliveries WHERE id = ?').get(cyDelivery) as { review: string }).review).toBe('Cy liked it');
    expect(isOpen(t, cyReport)).toBe(true);
  });

  it('has nothing to take down for a report about a person, and says to remove the account', async () => {
    const { t, a, b, g, report } = await reported();
    const id = await report(a, { kind: 'person', id: b.id, groupId: g });
    expect(() => removeReported(t.db, id, t.clock.now())).toThrow('Use remove-account to remove them.');
    expect(() => describeRemoval(t.db, 'nope')).toThrow("There's no report with the id nope.");
  });
});

describe('removing an account', () => {
  it('finds the account by report or email, removes it as Delete my account does, and closes reports about them', async () => {
    const { t, a, b, c, g, cm, report } = await reported();
    const aboutComment = await report(a, { kind: 'comment', id: cm });
    const aboutPerson = await report(c, { kind: 'person', id: b.id, groupId: g });
    expect(accountFor(t.db, aboutPerson).id).toBe(b.id);
    expect(accountFor(t.db, 'BEN@example.com').id).toBe(b.id);

    removeAccount(t.db, accountFor(t.db, aboutComment), t.clock.now());
    expect(t.db.prepare('SELECT 1 FROM users WHERE id = ?').get(b.id)).toBeUndefined();
    expect(openReports(t.db)).toEqual([]);
    // Ben's session no longer works; the group and Ana carry on.
    expect((await t.call('GET', '/me', b.session)).status).toBe(401);
    const groups = (await t.call('GET', '/groups', a.session)).body as { id: string }[];
    expect(groups.map((x) => x.id)).toEqual([g]);
    expect(() => accountFor(t.db, aboutPerson)).toThrow('already deleted their account, or been removed');
  });
});

describe("removing an account and the invite links they had", () => {
  it('gives each club they were in, or had left, a new one', async () => {
    const { t, a, b, c, g } = await reported();
    const left = await t.group('Left', [a, b]);
    const never = await t.group('Never in it', [a, c]);
    const alone = await t.group('Only them', [b]);
    await t.call('DELETE', `/groups/${left}/members/${b.id}`, b.session);
    const codes = () => Object.fromEntries((t.db.prepare('SELECT id, invite_code FROM groups').all() as { id: string; invite_code: string }[]).map((r) => [r.id, r.invite_code]));
    const before = codes();
    removeAccount(t.db, accountFor(t.db, 'ben@example.com'), t.clock.now());
    const after = codes();
    expect(after[alone]).toBeUndefined();
    expect(after[never]).toBe(before[never]);
    for (const id of [g, left]) {
      expect(after[id]).not.toBe(before[id]);
      expect((await t.call('GET', `/invites/${before[id]}/club`)).status).toBe(404);
      expect((await t.call('GET', `/invites/${after[id]}/club`)).status).toBe(200);
    }
  });
});

describe('the report email', () => {
  it('ends with the commands for acting on that report', async () => {
    const { t, a, b, g, cm, report } = await reported();
    const id = await report(a, { kind: 'comment', id: cm });
    const mail = t.mailer.sent.at(-1)!.text;
    expect(mail).toContain(`moderate.ts remove ${id}'`);
    expect(mail).toContain(`moderate.ts remove-account ${id}'`);
    await report(a, { kind: 'person', id: b.id, groupId: g });
    expect(t.mailer.sent.at(-1)!.text).not.toContain('moderate.ts remove ');
  });
});
