/**
 * What another app (dundundun) reads: for each of someone's groups, today's album and whether they've
 * answered it, and whether a pick is theirs to line up. Nothing here goes past what Today shows them:
 * an album appears only once it has reached them (`deliveries`), never one still lined up.
 */
import type { StatusView } from '../../shared/types.ts';
import { albumDayKey } from '../../shared/day.ts';
import { openUrlFor } from '../../shared/links.ts';
import type { UserRow } from './auth.ts';
import { recNotBlockedSql } from './blocks.ts';
import type { DB } from './db.ts';
import { pickDuties } from './nudges.ts';
import { deliveryRow, deliveryView, groupsFor, meView } from './views.ts';

export function statusView(db: DB, user: UserRow, now: Date): StatusView {
  const dayKey = albumDayKey(now, user.time_zone, user.drop_hour);
  const picks = pickDuties(db, user.id, now);
  const me = meView(user);
  const groups = groupsFor(db, user.id).map((g) => {
    const row = db.prepare(`SELECT id FROM deliveries WHERE group_id = ? AND user_id = ? AND day_key = ? AND imported = 0 AND ${recNotBlockedSql('rec_id', '?')}`).get(g.id, user.id, dayKey, user.id) as { id: string } | undefined;
    const d = row ? deliveryView(db, deliveryRow(db, row.id)!) : null;
    const pick = picks.find((p) => p.groupId === g.id);
    return {
      id: g.id,
      name: g.name,
      today: d
        ? {
            kind: d.album.kind,
            title: d.album.title,
            artist: d.album.artist,
            from: d.from.name,
            url: openUrlFor(d.album, me),
            // Done once it's submitted, not while it's still a draft.
            done: d.mine.reviewedAt !== null,
          }
        : null,
      pick: pick ? { forName: pick.forName, club: g.mode === 'club', dayKey: pick.dayKey } : null,
    };
  });
  return { dayKey, groups };
}
