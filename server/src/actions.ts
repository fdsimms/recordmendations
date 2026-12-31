/** Every change. Each checks that the person may make it: the app hides buttons, the server decides. */
import { randomInt } from 'node:crypto';
import { aNoun, COMMENT_MAX, FAVORITE_LINE_MAX, GROUP_MEMBERS_MAX, GROUP_MODES, GROUP_NAME_MAX, groupTakes, kindNoun, NAME_MAX, NOTE_MAX, QUEUE_MAX, REC_MEANING_MAX, REC_NOTE_MAX, SHARE_KINDS, trackKey, type AlbumKind, type GroupMode, type GroupShares, type ShareKind } from '../../shared/types.ts';
import { AVATAR_COLORS, AVATAR_EMOJI } from '../../shared/avatar.ts';
import { CLUB_COLORS } from '../../shared/clubColor.ts';
import { CADENCES, isValidTimeZone, shortDate, type Cadence } from '../../shared/day.ts';
import { PODCAST_SERVICES, SERVICES, type PodcastService } from '../../shared/links.ts';
import { DEFAULT_WRAP, isWrap, type Wrap } from '../../shared/wrap.ts';
import { recPath } from '../../shared/recPath.ts';
import { endOtherSessions, type UserRow } from './auth.ts';
import type { Ctx } from './context.ts';
import { type DB, iso, newId, tx } from './db.ts';
import { HttpError, notFound } from './errors.ts';
import { isWebToken, parseWebToken, pushTo } from './push.ts';
import { getAlbum } from './albums.ts';
import { hasBlocked } from './blocks.ts';
import { recordDeparture } from './departures.ts';
import { clubHadAlbum, isHeld, memberOrder } from './drops.ts';
import { clearListening } from './listening.ts';
import { pinnedMoment } from './transcripts.ts';
import { blockedWordMessage, hasBlockedWord } from './wordFilter.ts';
import { canSeeRec, deliveryRow, displayName, groupShares, isAdmin, isMember, linedUp, linedUpRecs, recRow, stillWrapped, submittedDraft, draftOf, usesRatings } from './views.ts';

/** Someone who left or was removed keeps what they got, to read, but no longer writes to the club. */
const requirePoster = (db: DB, groupId: string, userId: string) => {
  if (!isMember(db, groupId, userId)) throw new HttpError(403, "You're not in this club anymore, so you can't add to it.");
};

/** Text as typed, trimmed and held to `max`. Only a lyric quoted as a favorite line skips `text`'s word check. */
const limited = (v: unknown, max: number, what: string) => {
  const s = String(v ?? '').trim();
  if (s.length > max) throw new HttpError(400, `${what} can be up to ${max} characters.`);
  return s;
};

/** Every name, note and comment a person writes is checked here, length and words alike (wordFilter.ts). */
const text = (v: unknown, max: number, what: string) => {
  const s = limited(v, max, what);
  if (hasBlockedWord(s)) throw new HttpError(400, blockedWordMessage(what));
  return s;
};

/**
 * The line a sender loves from each favorite track, as `trackKey` to words. A line for a track that
 * isn't one of the favorites is refused, not dropped, so what the screen showed is what is kept.
 */
const trackLines = (v: unknown, favorites: string[]): Record<string, string> => {
  if (v === undefined || v === null) return {};
  if (typeof v !== 'object' || Array.isArray(v) || Object.keys(v).length > 200) throw new HttpError(400, "Those lines couldn't be saved.");
  const out: Record<string, string> = {};
  for (const [key, raw] of Object.entries(v as Record<string, unknown>)) {
    // A song's own words, quoted: lyrics can hold a word nobody may write themselves (the owner's choice).
    const line = limited(raw, FAVORITE_LINE_MAX, 'A favorite line');
    if (!line) continue;
    if (!favorites.includes(key)) throw new HttpError(400, 'Pick a track as a favorite before adding a line from it.');
    out[key] = line;
  }
  return out;
};

/** A list of favorite tracks (`disc-number`), checked for shape; one a pick makes is also checked against its album's own tracks. */
const trackKeys = (v: unknown, onAlbum?: string[]): string[] => {
  if (!Array.isArray(v) || v.length > 200 || v.some((k) => typeof k !== 'string' || !/^\d+-\d+$/.test(k))) throw new HttpError(400, "Those tracks couldn't be saved.");
  if (onAlbum && v.some((k) => !onAlbum.includes(k))) throw new HttpError(400, "One of those tracks isn't on this album. Pick them again.");
  return [...new Set(v as string[])];
};

const requireMember = (db: DB, groupId: string, userId: string) => {
  if (!isMember(db, groupId, userId)) throw notFound('That club');
};

/** Admin-only changes: `what` finishes "Only the group's admins can ...". */
const requireAdmin = (db: DB, groupId: string, userId: string, what: string) => {
  requireMember(db, groupId, userId);
  if (!isAdmin(db, groupId, userId)) throw new HttpError(403, `Only the club's admins can ${what}.`);
};

/** A group always has an admin: when the last one goes, whoever joined first among the rest becomes one. */
function keepAnAdmin(db: DB, groupId: string) {
  if (db.prepare('SELECT 1 FROM members WHERE group_id = ? AND admin = 1').get(groupId)) return;
  db.prepare('UPDATE members SET admin = 1 WHERE rowid = (SELECT rowid FROM members WHERE group_id = ? ORDER BY joined_at, rowid LIMIT 1)').run(groupId);
}

// ==== You ====

export function updateMe(db: DB, user: UserRow, body: Record<string, unknown>, now: Date) {
  const sets: string[] = [];
  const vals: (string | number | null)[] = [];
  if ('name' in body) {
    const name = text(body.name, NAME_MAX, 'Your name');
    if (!name) throw new HttpError(400, 'Type the name people know you by.');
    sets.push('name = ?');
    vals.push(name);
  }
  if ('service' in body) {
    if (!SERVICES.includes(body.service as never)) throw new HttpError(400, 'Pick Spotify, Apple Music or YouTube Music.');
    sets.push('service = ?');
    vals.push(String(body.service));
  }
  if ('podcastService' in body) {
    if (!PODCAST_SERVICES.includes(body.podcastService as PodcastService)) throw new HttpError(400, 'Pick Apple Podcasts, Spotify, Overcast, Pocket Casts or YouTube.');
    sets.push('podcast_service = ?');
    vals.push(String(body.podcastService));
  }
  if ('timeZone' in body) {
    if (typeof body.timeZone !== 'string' || !isValidTimeZone(body.timeZone)) throw new HttpError(400, "That time zone isn't one the app knows.");
    sets.push('time_zone = ?');
    vals.push(body.timeZone);
  }
  if ('dropHour' in body) {
    const h = Number(body.dropHour);
    if (!Number.isInteger(h) || h < 0 || h > 23) throw new HttpError(400, 'Pick an hour of the day.');
    sets.push('drop_hour = ?');
    vals.push(h);
  }
  if ('avatar' in body) {
    const a = (body.avatar ?? {}) as { color?: unknown; emoji?: unknown };
    if (a.color != null && !AVATAR_COLORS.includes(a.color as string)) throw new HttpError(400, "That isn't one of the avatar colors. Pick one from the list.");
    if (a.emoji != null && !AVATAR_EMOJI.includes(a.emoji as string)) throw new HttpError(400, "That isn't one of the avatar emoji. Pick one from the list.");
    sets.push('avatar_color = ?', 'avatar_emoji = ?');
    vals.push((a.color as string | null | undefined) ?? null, (a.emoji as string | null | undefined) ?? null);
  }
  for (const [key, col] of [
    ['pushDrops', 'push_drops'],
    ['pushActivity', 'push_activity'],
    ['emailDrops', 'email_drops'],
    ['nudges', 'nudges'],
    ['shareListening', 'share_listening'],
    ['showTranscripts', 'show_transcripts'],
    ['wrapPicks', 'wrap_picks'],
    ['recordPlayer', 'record_player'],
  ] as const) {
    if (key in body) {
      sets.push(`${col} = ?`);
      vals.push(body[key] ? 1 : 0);
    }
  }
  if (sets.length) db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals, user.id);
  // Turning sharing off takes back what was already sent, not only what's sent from now on.
  if ('shareListening' in body && !body.shareListening) clearListening(db, user.id);
  // Turning wrapping off opens whatever is still wrapped.
  if ('wrapPicks' in body && !body.wrapPicks) db.prepare('UPDATE deliveries SET opened_at = ? WHERE user_id = ? AND opened_at IS NULL').run(iso(now), user.id);
  return db.prepare('SELECT * FROM users WHERE id = ?').get(user.id) as unknown as UserRow;
}

export function deleteAccount(db: DB, user: UserRow) {
  tx(db, () => {
    // Groups they made pass to whoever joined next; a group left empty goes.
    for (const g of db.prepare('SELECT id FROM groups WHERE created_by = ?').all(user.id) as { id: string }[]) {
      const next = db.prepare('SELECT user_id FROM members WHERE group_id = ? AND user_id != ? ORDER BY joined_at, rowid LIMIT 1').get(g.id, user.id) as { user_id: string } | undefined;
      if (next) db.prepare('UPDATE groups SET created_by = ? WHERE id = ?').run(next.user_id, g.id);
      else db.prepare('DELETE FROM groups WHERE id = ?').run(g.id);
    }
    const groups = (db.prepare('SELECT group_id FROM members WHERE user_id = ?').all(user.id) as { group_id: string }[]).map((m) => m.group_id);
    db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
    // Sign-in codes are kept by email, not account, so they don't go with the user row.
    db.prepare('DELETE FROM login_codes WHERE email = ?').run(user.email);
    for (const id of groups) if (db.prepare('SELECT 1 FROM groups WHERE id = ?').get(id)) keepAnAdmin(db, id);
  });
}

export function addPushToken(db: DB, user: UserRow, token: unknown, now: Date) {
  const t = String(token ?? '');
  const ok = /^(Expo|Exponent)PushToken\[[^\]]+\]$/.test(t) || (isWebToken(t) && parseWebToken(t));
  if (!ok) throw new HttpError(400, "That isn't a notification token.");
  db.prepare('INSERT INTO push_tokens (token, user_id, created_at) VALUES (?, ?, ?) ON CONFLICT(token) DO UPDATE SET user_id = excluded.user_id').run(t, user.id, iso(now));
}

export function removePushToken(db: DB, user: UserRow, token: string) {
  db.prepare('DELETE FROM push_tokens WHERE token = ? AND user_id = ?').run(token, user.id);
}

/**
 * Signs this person out everywhere but here. The other devices' notifications go too: a lost phone would
 * otherwise go on showing each new album on its lock screen. `pushToken` is this device's own, which stays.
 */
export function signOutOthers(db: DB, user: UserRow, session: string, pushToken: unknown, now: Date): { others: boolean } {
  const keep = typeof pushToken === 'string' ? pushToken : '';
  return tx(db, () => {
    db.prepare('DELETE FROM push_tokens WHERE user_id = ? AND token != ?').run(user.id, keep);
    return { others: endOtherSessions(db, user.id, session, now) };
  });
}

// ==== Groups ====

// No 0/O or 1/I/L, so a code read aloud or typed from a text can't be mistyped.
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function newInviteCode(db: DB): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < 8; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!db.prepare('SELECT 1 FROM groups WHERE invite_code = ?').get(code)) return code;
  }
}

export function normalizeInviteCode(raw: unknown): string {
  // Accept a whole pasted invite link as well as the code itself.
  const s = String(raw ?? '').trim();
  const fromLink = /join\/([A-Za-z0-9]+)/.exec(s)?.[1];
  return (fromLink ?? s).toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function createGroup(db: DB, user: UserRow, name: unknown, now: Date): string {
  const n = text(name, GROUP_NAME_MAX, 'A club name');
  if (!n) throw new HttpError(400, 'Give the club a name.');
  const id = newId();
  tx(db, () => {
    db.prepare('INSERT INTO groups (id, name, invite_code, created_by, created_at) VALUES (?, ?, ?, ?, ?)').run(id, n, newInviteCode(db), user.id, iso(now));
    db.prepare('INSERT INTO members (group_id, user_id, joined_at, admin) VALUES (?, ?, ?, 1)').run(id, user.id, iso(now));
  });
  return id;
}

export function renameGroup(db: DB, user: UserRow, groupId: string, name: unknown) {
  requireAdmin(db, groupId, user.id, 'rename it');
  const n = text(name, GROUP_NAME_MAX, 'A club name');
  if (!n) throw new HttpError(400, 'Give the club a name.');
  db.prepare('UPDATE groups SET name = ? WHERE id = ?').run(n, groupId);
}

/** The color shown beside the club's name. Admins only, like its name. */
export function setGroupColor(db: DB, user: UserRow, groupId: string, color: unknown) {
  requireAdmin(db, groupId, user.id, 'change its color');
  if (typeof color !== 'string' || !CLUB_COLORS.includes(color)) throw new HttpError(400, 'Pick one of the colors shown.');
  db.prepare('UPDATE groups SET color = ? WHERE id = ?').run(color, groupId);
}

/** How the group's picks go out, how often, what it shares and whether it rates. Admins only: they change what everyone gets and when. */
export function updateGroupSettings(db: DB, user: UserRow, groupId: string, body: { mode?: unknown; cadence?: unknown; weeklyDay?: unknown; shares?: unknown; ratings?: unknown; paused?: unknown }) {
  requireAdmin(db, groupId, user.id, 'change how its picks go out');
  if ('mode' in body) {
    if (!GROUP_MODES.includes(body.mode as GroupMode)) throw new HttpError(400, 'Pick "Everyone gets their own" or "Everyone gets the same".');
    db.prepare('UPDATE groups SET mode = ? WHERE id = ?').run(String(body.mode), groupId);
    // Only an album club can be paused, so leaving club mode lifts it instead of leaving a group stuck.
    if (body.mode !== 'club') db.prepare('UPDATE groups SET paused = 0 WHERE id = ?').run(groupId);
  }
  if ('paused' in body) {
    if (typeof body.paused !== 'boolean') throw new HttpError(400, 'Pause or resume the club.');
    const mode = (db.prepare('SELECT mode FROM groups WHERE id = ?').get(groupId) as { mode: string }).mode;
    if (body.paused && mode !== 'club') throw new HttpError(400, 'Only a club where everyone gets the same pick can be paused.');
    db.prepare('UPDATE groups SET paused = ? WHERE id = ?').run(body.paused ? 1 : 0, groupId);
  }
  if ('cadence' in body) {
    if (!CADENCES.includes(body.cadence as Cadence)) throw new HttpError(400, 'Pick every day, weekdays or once a week.');
    db.prepare('UPDATE groups SET cadence = ? WHERE id = ?').run(String(body.cadence), groupId);
  }
  if ('ratings' in body) {
    if (typeof body.ratings !== 'boolean') throw new HttpError(400, 'Turn ratings on or off.');
    db.prepare('UPDATE groups SET ratings = ? WHERE id = ?').run(body.ratings ? 1 : 0, groupId);
  }
  if ('shares' in body) {
    const kinds = Array.isArray(body.shares) ? [...new Set(body.shares)] : [];
    if (!kinds.length || kinds.some((k) => !SHARE_KINDS.includes(k as ShareKind))) {
      throw new HttpError(400, 'Pick at least one: albums, podcast episodes, or videos and mixes.');
    }
    db.prepare('UPDATE groups SET shares = ? WHERE id = ?').run(SHARE_KINDS.filter((k) => kinds.includes(k)).join(','), groupId);
  }
  if ('weeklyDay' in body) {
    const d = Number(body.weeklyDay);
    if (!Number.isInteger(d) || d < 0 || d > 6) throw new HttpError(400, 'Pick a day of the week.');
    db.prepare('UPDATE groups SET weekly_day = ? WHERE id = ?').run(d, groupId);
  }
}

/** Gives a club a new invite code, so links with the old one stop working. Whoever calls it has checked that they may. */
export function renewInvite(db: DB, groupId: string) {
  db.prepare('UPDATE groups SET invite_code = ? WHERE id = ?').run(newInviteCode(db), groupId);
}

export function resetInvite(db: DB, user: UserRow, groupId: string) {
  requireAdmin(db, groupId, user.id, 'make a new invite link');
  renewInvite(db, groupId);
}

function invitedGroup(db: DB, code: unknown) {
  const g = db.prepare('SELECT id, name FROM groups WHERE invite_code = ?').get(normalizeInviteCode(code)) as { id: string; name: string } | undefined;
  if (!g) throw new HttpError(404, "That invite isn't valid anymore. Ask for a new link.");
  return g;
}

/** What an invite link shows before signing in: the club's name and nothing else, since anyone holding the link can read it. */
export const inviteClub = (db: DB, code: unknown) => ({ name: invitedGroup(db, code).name });

export function invitePreview(db: DB, code: unknown) {
  const g = invitedGroup(db, code);
  const people = (db.prepare('SELECT u.name, u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? ORDER BY m.joined_at, m.rowid').all(g.id) as {
    name: string | null;
    email: string;
  }[]).map((u) => displayName(u));
  return { groupId: g.id, name: g.name, members: people };
}

/** An invite code in its plain form if it still opens a club, else null. */
export function liveInviteCode(db: DB, raw: unknown): string | null {
  const code = normalizeInviteCode(raw);
  return db.prepare('SELECT 1 FROM groups WHERE invite_code = ?').get(code) ? code : null;
}

/** `joined` is false for someone who was already in the club and opened its invite again. */
export function joinGroup(db: DB, user: UserRow, code: unknown, now: Date): { groupId: string; joined: boolean } {
  const { groupId } = invitePreview(db, code);
  if (isMember(db, groupId, user.id)) return { groupId, joined: false };
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM members WHERE group_id = ?').get(groupId) as { n: number };
  if (n >= GROUP_MEMBERS_MAX) throw new HttpError(409, `That club is full (${GROUP_MEMBERS_MAX} people).`);
  db.prepare('INSERT INTO members (group_id, user_id, joined_at) VALUES (?, ?, ?)').run(groupId, user.id, iso(now));
  return { groupId, joined: true };
}

/**
 * Leaving (yourself) or removing someone (admins only). History stays with the group. Removing someone
 * also gives the club a new invite code: they have the old link, and it would let them straight back in.
 */
export function removeMember(db: DB, user: UserRow, groupId: string, memberId: string, now: Date) {
  if (memberId === user.id) requireMember(db, groupId, user.id);
  else requireAdmin(db, groupId, user.id, 'remove people from it');
  const g = db.prepare('SELECT created_by FROM groups WHERE id = ?').get(groupId) as { created_by: string };
  tx(db, () => {
    const gone = db.prepare('DELETE FROM members WHERE group_id = ? AND user_id = ?').run(groupId, memberId);
    // Someone who wasn't in it (two admins removing the same person at once) changes nothing.
    if (!gone.changes) return;
    const left = db.prepare('SELECT user_id FROM members WHERE group_id = ? ORDER BY joined_at, rowid LIMIT 1').get(groupId) as { user_id: string } | undefined;
    if (!left) {
      db.prepare('DELETE FROM groups WHERE id = ?').run(groupId);
      return;
    }
    recordDeparture(db, groupId, memberId, iso(now));
    if (memberId !== user.id) renewInvite(db, groupId);
    keepAnAdmin(db, groupId);
    // created_by only says who started it, but it must name someone still around.
    if (g.created_by === memberId) db.prepare('UPDATE groups SET created_by = ? WHERE id = ?').run(left.user_id, groupId);
  });
}

/** Makes someone an admin, or not (admins only). The last admin can't stop being one: someone has to be. */
export function setAdmin(db: DB, user: UserRow, groupId: string, memberId: string, admin: unknown) {
  requireAdmin(db, groupId, user.id, 'choose who else is one');
  if (typeof admin !== 'boolean') throw new HttpError(400, 'Say whether they should be an admin.');
  if (!isMember(db, groupId, memberId)) throw new HttpError(400, "That person isn't in this club anymore.");
  if (!admin) {
    const others = db.prepare('SELECT COUNT(*) AS n FROM members WHERE group_id = ? AND admin = 1 AND user_id != ?').get(groupId, memberId) as { n: number };
    if (others.n === 0) throw new HttpError(409, 'A club needs at least one admin. Make someone else an admin first.');
  }
  db.prepare('UPDATE members SET admin = ? WHERE group_id = ? AND user_id = ?').run(admin ? 1 : 0, groupId, memberId);
}

// ==== Queue ====

const SHARE_WORDS: Record<ShareKind, string> = { albums: 'albums', episodes: 'podcast episodes', videos: 'videos and mixes' };
/** "albums", "albums and podcast episodes": what a group takes, in a sentence. */
export function sharesPhrase(shares: GroupShares): string {
  const words = shares.map((k) => SHARE_WORDS[k]);
  return words.length <= 1 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
}

type NewRec = { groupId?: unknown; albumId?: unknown; toUserId?: unknown; note?: unknown; meaning?: unknown; favoriteTracks?: unknown; favoriteLines?: unknown; wrap?: unknown };

/**
 * Lines a pick up. `replaces` is one of the sender's own picks still lined up in that group: this one
 * takes its place in the queue and that one is gone, which is how to add one when the queue is full.
 * Both happen or neither does, so a pick that's refused leaves the old one where it was. `replaced` is
 * false when that one had already gone out by then; this one is added like any other, if there's room.
 */
export function addRec(db: DB, user: UserRow, body: NewRec & { replaces?: unknown }, now: Date): { id: string; replaced: boolean } {
  return tx(db, () => {
    const old = body.replaces ? linedUpRecs(db, user.id, String(body.groupId ?? ''), now).find((r) => r.id === body.replaces) : undefined;
    if (old) removeRec(db, user, old.id, now);
    return { id: lineUp(db, user, body, now, old?.position), replaced: !!old };
  });
}

/** `place` is the queue position it takes over; without one it goes last, and only if there's room. */
function lineUp(db: DB, user: UserRow, body: NewRec, now: Date, place?: number): string {
  const groupId = String(body.groupId ?? '');
  requireMember(db, groupId, user.id);
  const albumId = String(body.albumId ?? '');
  if (!db.prepare('SELECT 1 FROM albums WHERE id = ?').get(albumId)) throw new HttpError(400, "That album couldn't be found. Search for it again.");
  const g = db.prepare('SELECT name, mode FROM groups WHERE id = ?').get(groupId) as { name: string; mode: string };
  const kind = (db.prepare('SELECT kind FROM albums WHERE id = ?').get(albumId) as { kind: AlbumKind }).kind;
  const shares = groupShares(db, groupId);
  if (!groupTakes(shares, kind)) {
    throw new HttpError(409, `${g.name} only shares ${sharesPhrase(shares)}. Whoever started it can change that on the club's page.`);
  }
  const club = g.mode === 'club';
  const lined = linedUp(db, user.id, groupId, now);
  if (place === undefined && lined >= QUEUE_MAX) {
    const others = db.prepare('SELECT u.name, u.email FROM members m JOIN users u ON u.id = m.user_id WHERE m.group_id = ? AND m.user_id != ?').all(groupId, user.id) as {
      name: string | null;
      email: string;
    }[];
    const forWhom = others.length === 1 && !club ? displayName(others[0]) : g.name;
    throw new HttpError(409, `You already have ${lined} lined up for ${forWhom}. Replace one of them, or wait until one goes out.`);
  }
  // In an album club every pick goes to the whole group. A screen from before it was one can still name a person:
  // what's written with that one is for them, so it's refused rather than sent to everyone.
  const named = body.toUserId ? String(body.toUserId) : null;
  if (club && named && memberOrder(db, groupId).some((id) => id !== user.id && id !== named)) {
    throw new HttpError(409, `Everyone in ${g.name} now gets the same pick, so this would go to everyone. If that's fine, close this and add it again.`);
  }
  const to = club ? null : named;
  if (to === user.id) throw new HttpError(400, "Pick someone else: albums you send go to the others in the club.");
  if (to && !isMember(db, groupId, to)) throw new HttpError(400, "That person isn't in this club anymore.");
  const note = text(body.note, REC_NOTE_MAX, 'A note');
  const meaning = text(body.meaning, REC_MEANING_MAX, 'What it means to you');
  const favorites = trackKeys(body.favoriteTracks ?? [], getAlbum(db, albumId).tracks.map(trackKey));
  const lines = trackLines(body.favoriteLines, favorites);
  const wrap = wrapOf(body.wrap ?? DEFAULT_WRAP);
  if (club) {
    const had = clubHadAlbum(db, groupId, albumId, user.id, now);
    if (had?.known) throw new HttpError(409, `The club already had this ${kindNoun(kind)} on ${shortDate(had.dayKey)}.`);
    const queued = db
      .prepare(
        `SELECT r.id FROM recs r WHERE r.group_id = ? AND r.sender_id = ? AND r.album_id = ? AND r.withdrawn_at IS NULL AND NOT EXISTS (SELECT 1 FROM club_days c WHERE c.rec_id = r.id)
           -- One for somebody who has left isn't in the queue anymore (stillQueued).
           AND (r.to_user_id IS NULL OR r.to_user_id IN (SELECT user_id FROM members WHERE group_id = r.group_id))`,
      )
      .get(groupId, user.id, albumId) as { id: string } | undefined;
    if (queued && isHeld(db, queued.id)) throw new HttpError(409, `You already picked this ${kindNoun(kind)} for one person. Send it to everyone from your queue.`);
    if (queued) throw new HttpError(409, `This ${kindNoun(kind)} is already in your queue for the club.`);
  } else if (to) {
    const had = db
      .prepare(
        `SELECT d.rec_id, d.day_key, s.name, s.email FROM deliveries d JOIN recs r ON r.id = d.rec_id JOIN users s ON s.id = r.sender_id
         WHERE d.user_id = ? AND d.group_id = ? AND r.album_id = ?`,
      )
      .get(to, groupId, albumId) as { rec_id: string; day_key: string; name: string | null; email: string } | undefined;
    // Who sent it, and when, only for someone it has reached too: it may be on its way to them, or waiting for them to open it.
    if (had) throw new HttpError(409, `They already got this ${kindNoun(kind)}${canSeeRec(db, recRow(db, had.rec_id)!, user.id) && !stillWrapped(db, had.rec_id, user.id) ? ` from ${displayName(had)} on ${shortDate(had.day_key)}` : ''}.`);
    const queued = db
      .prepare('SELECT 1 FROM recs WHERE group_id = ? AND sender_id = ? AND album_id = ? AND withdrawn_at IS NULL AND (to_user_id = ? OR to_user_id IS NULL) AND NOT EXISTS (SELECT 1 FROM deliveries WHERE rec_id = recs.id AND user_id = ?)')
      .get(groupId, user.id, albumId, to, to);
    if (queued) throw new HttpError(409, `This ${kindNoun(kind)} is already in your queue for them.`);
  } else {
    const queued = db.prepare('SELECT 1 FROM recs WHERE group_id = ? AND sender_id = ? AND album_id = ? AND withdrawn_at IS NULL AND to_user_id IS NULL').get(groupId, user.id, albumId);
    if (queued) throw new HttpError(409, `You've already sent this ${kindNoun(kind)} to everyone in this club.`);
  }
  const { max } = db.prepare('SELECT MAX(position) AS max FROM recs WHERE group_id = ? AND sender_id = ?').get(groupId, user.id) as { max: number | null };
  const id = newId();
  db.prepare('INSERT INTO recs (id, group_id, sender_id, to_user_id, album_id, note, meaning, favorite_tracks, favorite_lines, wrap, position, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    id,
    groupId,
    user.id,
    to,
    albumId,
    note,
    meaning,
    JSON.stringify(favorites),
    JSON.stringify(lines),
    wrap,
    place ?? (max ?? 0) + 1,
    iso(now),
  );
  return id;
}

function ownRec(db: DB, user: UserRow, recId: string) {
  const rec = recRow(db, recId);
  if (!rec || rec.sender_id !== user.id) throw notFound('That album');
  return rec;
}

function wrapOf(v: unknown): Wrap {
  if (!isWrap(v)) throw new HttpError(400, 'Pick wrapping paper or a record mailer.');
  return v;
}

/** Changes the note, what it means, the favorite tracks or the wrapping (any time: they're the sender's) or who it's for (only before it reached anyone). */
export function editRec(db: DB, user: UserRow, recId: string, body: { note?: unknown; meaning?: unknown; favoriteTracks?: unknown; favoriteLines?: unknown; wrap?: unknown; toUserId?: unknown }) {
  const rec = ownRec(db, user, recId);
  requirePoster(db, rec.group_id, user.id);
  if ('note' in body) db.prepare('UPDATE recs SET note = ? WHERE id = ?').run(text(body.note, REC_NOTE_MAX, 'A note'), recId);
  if ('meaning' in body) db.prepare('UPDATE recs SET meaning = ? WHERE id = ?').run(text(body.meaning, REC_MEANING_MAX, 'What it means to you'), recId);
  if ('wrap' in body) db.prepare('UPDATE recs SET wrap = ? WHERE id = ?').run(wrapOf(body.wrap), recId);
  if ('favoriteTracks' in body || 'favoriteLines' in body) {
    const tracks = getAlbum(db, rec.album_id).tracks.map(trackKey);
    const favorites = 'favoriteTracks' in body ? trackKeys(body.favoriteTracks, tracks) : (JSON.parse(rec.favorite_tracks) as string[]);
    // Lines not sent along with a change of favorites stay for the tracks that are still favorites.
    const kept = Object.fromEntries(Object.entries(JSON.parse(rec.favorite_lines) as Record<string, string>).filter(([k]) => favorites.includes(k)));
    const lines = 'favoriteLines' in body ? trackLines(body.favoriteLines, favorites) : kept;
    db.prepare('UPDATE recs SET favorite_tracks = ?, favorite_lines = ? WHERE id = ?').run(JSON.stringify(favorites), JSON.stringify(lines), recId);
  }
  if ('toUserId' in body) {
    const to = body.toUserId ? String(body.toUserId) : null;
    if (to && (db.prepare('SELECT mode FROM groups WHERE id = ?').get(rec.group_id) as { mode: string }).mode === 'club') {
      throw new HttpError(400, 'In this club every pick goes to everyone.');
    }
    if (db.prepare('SELECT 1 FROM deliveries WHERE rec_id = ?').get(recId)) throw new HttpError(409, "This album has already reached someone, so who it's for can't change.");
    if (to === user.id) throw new HttpError(400, 'Pick someone else.');
    if (to && !isMember(db, rec.group_id, to)) throw new HttpError(400, "That person isn't in this club anymore.");
    db.prepare('UPDATE recs SET to_user_id = ? WHERE id = ?').run(to, recId);
  }
}

/** Takes an album out of the queue. Once it has reached someone, it stays in their history and stops going to anyone else. */
export function removeRec(db: DB, user: UserRow, recId: string, now: Date) {
  ownRec(db, user, recId);
  if (db.prepare('SELECT 1 FROM deliveries WHERE rec_id = ?').get(recId)) db.prepare('UPDATE recs SET withdrawn_at = ? WHERE id = ?').run(iso(now), recId);
  else db.prepare('DELETE FROM recs WHERE id = ?').run(recId);
}

/** Puts a group's queue in the order given (the sender's own recs only; any left out keep their place after). */
export function reorderQueue(db: DB, user: UserRow, groupId: string, order: unknown) {
  requireMember(db, groupId, user.id);
  if (!Array.isArray(order)) throw new HttpError(400, 'Send the new order as a list.');
  tx(db, () => {
    const stmt = db.prepare('UPDATE recs SET position = ? WHERE id = ? AND sender_id = ? AND group_id = ?');
    order.forEach((id, i) => stmt.run(i + 1, String(id), user.id, groupId));
  });
}

// ==== Listening ====

/** Pressing play counts as listening: marks this person's delivery of a rec, if they have one. */
export async function playedRec(ctx: Ctx, user: UserRow, recId: string) {
  const d = ctx.db.prepare('SELECT id FROM deliveries WHERE rec_id = ? AND user_id = ? AND listened_at IS NULL').get(recId, user.id) as { id: string } | undefined;
  if (d) await reviewDelivery(ctx, user, d.id, { listened: true });
  return !!d;
}

/**
 * Your rating, note and favorite tracks are saved as a draft as you go (only you see it), and go out to
 * everyone else when the body has `submit: true`. Listening is not part of the review: it takes effect at once.
 */
export async function reviewDelivery(ctx: Ctx, user: UserRow, deliveryId: string, body: Record<string, unknown>) {
  const { db } = ctx;
  const d = deliveryRow(db, deliveryId);
  if (!d || d.user_id !== user.id) throw notFound('That album');
  const now = ctx.now();
  const sets: string[] = [];
  const vals: (string | number | null)[] = [];
  const draft = draftOf(d);
  let edited = false;
  if ('listened' in body) {
    sets.push('listened_at = ?');
    vals.push(body.listened ? (d.listened_at ?? iso(now)) : null);
  }
  if ('rating' in body) {
    const r = body.rating === null ? null : Number(body.rating);
    if (r !== null && (!Number.isInteger(r) || r < 1 || r > 5)) throw new HttpError(400, 'A rating is 1 to 5.');
    if (r !== null && !usesRatings(db, d.group_id)) {
      const g = db.prepare('SELECT name FROM groups WHERE id = ?').get(d.group_id) as { name: string };
      throw new HttpError(400, `${g.name} doesn't use ratings. Write a note instead.`);
    }
    draft.rating = r;
    edited = true;
  }
  if ('note' in body) {
    draft.note = text(body.note, NOTE_MAX, 'A note');
    edited = true;
  }
  if ('favoriteTracks' in body) {
    draft.favoriteTracks = trackKeys(body.favoriteTracks);
    edited = true;
  }
  const submit = body.submit === true;
  if (submit) requirePoster(db, d.group_id, user.id);
  if (submit && d.reviewed_at === null && draft.rating === null && !draft.note) throw new HttpError(400, 'Add a rating or a note before you submit.');
  // Writing a review means they listened.
  if ((edited || submit) && !('listened' in body) && !d.listened_at) {
    sets.push('listened_at = ?');
    vals.push(iso(now));
  }
  if (submit) {
    sets.push('rating = ?', 'review = ?', 'favorite_tracks = ?', 'reviewed_at = ?', 'draft = ?');
    vals.push(draft.rating, draft.note, JSON.stringify(draft.favoriteTracks), iso(now), null);
  } else if (edited) {
    const same = JSON.stringify(draft) === JSON.stringify(submittedDraft(d));
    sets.push('draft = ?');
    vals.push(same ? null : JSON.stringify(draft));
  }
  if (!sets.length) return;
  // Listening or writing about it opens it too (an app from before wrapping has no other way to say so).
  if (!d.opened_at) {
    sets.push('opened_at = ?');
    vals.push(iso(now));
  }
  db.prepare(`UPDATE deliveries SET ${sets.join(', ')} WHERE id = ?`).run(...vals, deliveryId);

  // The sender hears about the first submitted review only, not every update after it.
  if (submit && !d.reviewed_at) {
    const after = deliveryRow(db, deliveryId)!;
    const rec = recRow(db, d.rec_id)!;
    const sender = db.prepare('SELECT * FROM users WHERE id = ?').get(rec.sender_id) as UserRow | undefined;
    if (!sender?.push_activity || hasBlocked(db, sender.id, user.id) || !isMember(db, rec.group_id, sender.id)) return;
    const album = getAlbum(db, rec.album_id);
    const stars = after.rating && usesRatings(db, d.group_id) ? ` ${'★'.repeat(after.rating)}${'☆'.repeat(5 - after.rating)}` : '';
    await pushTo(db, ctx.pusher, sender.id, {
      title: `${displayName(user)} reviewed ${album.title}${stars}`,
      body: after.review || `${displayName(user)} rated the album you sent.`,
      data: { path: recPath(rec.id, 'said') },
    });
  }
}

export async function addComment(ctx: Ctx, user: UserRow, recId: string, body: unknown, moment?: unknown) {
  const { db } = ctx;
  const rec = recRow(db, recId);
  if (!rec || !canSeeRec(db, rec, user.id)) throw notFound('That album');
  requirePoster(db, rec.group_id, user.id);
  const b = text(body, COMMENT_MAX, 'A comment');
  // A pinned moment may stand on its own, with nothing typed beside it.
  if (!b && (moment === undefined || moment === null)) throw new HttpError(400, 'Type a comment first.');
  const pinned = moment === undefined || moment === null ? null : pinnedMoment(db, rec.album_id, (moment as { at?: unknown }).at);
  const now = ctx.now();
  const id = newId();
  db.prepare('INSERT INTO comments (id, rec_id, user_id, body, created_at, moment_at, moment_text) VALUES (?, ?, ?, ?, ?, ?, ?)').run(id, recId, user.id, b, iso(now), pinned?.at ?? null, pinned?.text ?? null);
  markRead(db, user, recId, now);
  const album = getAlbum(db, rec.album_id);
  const others = new Set<string>([rec.sender_id, ...(db.prepare('SELECT user_id FROM deliveries WHERE rec_id = ?').all(recId) as { user_id: string }[]).map((r) => r.user_id)]);
  others.delete(user.id);
  for (const uid of others) {
    const u = db.prepare('SELECT push_activity FROM users WHERE id = ?').get(uid) as { push_activity: number } | undefined;
    // Nor to someone who blocked its sender (they can't open it) or who left the club.
    if (!u?.push_activity || hasBlocked(db, uid, user.id) || !canSeeRec(db, rec, uid) || !isMember(db, rec.group_id, uid)) continue;
    // Someone who hasn't opened it yet hears that there's a comment, not what it's about.
    const said = stillWrapped(db, recId, uid) ? { title: `${displayName(user)} commented on ${aNoun(album.kind)} you haven't opened`, body: 'Open it to see what they said.' } : { title: `${displayName(user)} on ${album.title}`, body: b || pinned?.text || '' };
    await pushTo(db, ctx.pusher, uid, { ...said, data: { path: recPath(recId, 'talk') } });
  }
  return id;
}

export function deleteComment(db: DB, user: UserRow, commentId: string) {
  const c = db.prepare('SELECT user_id FROM comments WHERE id = ?').get(commentId) as { user_id: string } | undefined;
  if (!c || c.user_id !== user.id) throw notFound('That comment');
  db.prepare('DELETE FROM comments WHERE id = ?').run(commentId);
}

/** The recipient's read marker for a rec's comments (the sender follows them in their activity instead). Reading an album's page means it's open: the app doesn't send this while it's wrapped. */
export function markRead(db: DB, user: UserRow, recId: string, now: Date) {
  db.prepare('UPDATE deliveries SET comments_read_at = $now, opened_at = COALESCE(opened_at, $now) WHERE rec_id = $rec AND user_id = $me').run({ $now: iso(now), $rec: recId, $me: user.id });
}

/** They unwrapped it: from here on it's an album like any other to them, on every device. */
export function openDelivery(db: DB, user: UserRow, deliveryId: string, now: Date) {
  const d = deliveryRow(db, deliveryId);
  if (!d || d.user_id !== user.id) throw notFound('That album');
  if (!d.opened_at) db.prepare('UPDATE deliveries SET opened_at = ? WHERE id = ?').run(iso(now), deliveryId);
}

export function markActivitySeen(db: DB, user: UserRow, now: Date) {
  db.prepare('UPDATE users SET activity_seen_at = ? WHERE id = ?').run(iso(now), user.id);
}
