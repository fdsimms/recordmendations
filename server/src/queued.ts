/** What to tell someone about a pick they just lined up that didn't go out: when it will. The app and the share extension show it as it is. */
import { albumDayKey, nextDropDay, upcomingDayLabel } from '../../shared/day.ts';
import type { UserRow } from './auth.ts';
import type { DB } from './db.ts';
import { groupSettings, heldPick, memberOrder } from './drops.ts';
import { displayName, queueView } from './views.ts';

export function queuedNote(db: DB, user: UserRow, recId: string, now: Date): string | undefined {
  const queue = queueView(db, user.id, now);
  const rec = queue.find((r) => r.id === recId);
  if (!rec) return undefined;
  const settings = groupSettings(db, rec.groupId)!;
  const { name } = db.prepare('SELECT name FROM groups WHERE id = ?').get(rec.groupId) as { name: string };
  const others = memberOrder(db, rec.groupId).filter((id) => id !== user.id);
  if (others.length === 0) return `It goes out once someone joins ${name}.`;
  if (settings.paused) return `It goes out after ${name} resumes.`;
  const club = settings.mode === 'club';
  const only = club ? null : (rec.to?.id ?? (others.length === 1 ? others[0] : null));
  // Only their own picks are named or counted: what anyone else has lined up is a surprise.
  const ahead = queue
    .slice(0, queue.indexOf(rec))
    .filter((r) => r.groupId === rec.groupId && !r.held)
    .filter((r) => (only ? (!r.to || r.to.id === only) && !r.deliveredTo.some((p) => p.id === only) : !r.to))
    .at(-1);
  if (club) return ahead ? `It goes to everyone in ${name} on your turn after ${ahead.album.title}.` : `It goes to everyone in ${name} on your next turn.`;
  if (!only) return ahead ? `It goes out after ${ahead.album.title}.` : "It's next in your queue.";
  const them = db.prepare('SELECT id, name, email, time_zone, drop_hour FROM users WHERE id = ?').get(only) as Pick<UserRow, 'id' | 'name' | 'email' | 'time_zone' | 'drop_hour'>;
  const who = displayName(them);
  if (ahead) return `${who} gets it after ${ahead.album.title}.`;
  // With more people in the club, others take turns sending to them, so there's no day to promise.
  if (others.length > 1) return `It's the next one ${who} gets from you.`;
  const today = albumDayKey(now, them.time_zone, them.drop_hour);
  const day = nextDropDay(today, settings.cadence, settings.weekly_day);
  // Asked as of their next album day, so today's unheard one counts too.
  const held = heldPick(db, rec.groupId, them, day);
  if (held && !(db.prepare('SELECT listened_at FROM deliveries WHERE id = ?').get(held) as { listened_at: string | null }).listened_at) {
    return `${who} gets it after they listen to the last one.`;
  }
  // It didn't go out just now, so their current day is taken, closed or not an album day.
  const label = upcomingDayLabel(day, albumDayKey(now, user.time_zone, user.drop_hour));
  return `${who} gets it ${label === 'today' || label === 'tomorrow' ? label : `on ${label}`}.`;
}
