import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';

export type DB = DatabaseSync;

// Each entry runs once, in order; PRAGMA user_version records how many have run.
// Never edit one that has shipped: add a new entry instead. server/test/migrations.test.ts pins every
// shipped entry, so editing, moving or inserting before one fails the build.
export const MIGRATIONS = [
  `
  CREATE TABLE users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT,
    service TEXT NOT NULL DEFAULT 'spotify',
    time_zone TEXT NOT NULL DEFAULT 'America/New_York',
    drop_hour INTEGER NOT NULL DEFAULT 7,
    push_drops INTEGER NOT NULL DEFAULT 1,
    push_activity INTEGER NOT NULL DEFAULT 1,
    email_drops INTEGER NOT NULL DEFAULT 0,
    -- When they last opened their activity feed: reviews and comments after this are "new".
    activity_seen_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE login_codes (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL COLLATE NOCASE,
    code_hash TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX login_codes_email ON login_codes(email, created_at);
  CREATE TABLE sessions (
    id_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE TABLE groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    invite_code TEXT NOT NULL UNIQUE,
    created_by TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  );
  CREATE TABLE members (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (group_id, user_id)
  );
  CREATE INDEX members_user ON members(user_id);
  CREATE TABLE albums (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    year INTEGER,
    genre TEXT,
    artwork_url TEXT,
    track_count INTEGER,
    apple_id TEXT UNIQUE,
    spotify_id TEXT UNIQUE,
    links TEXT NOT NULL DEFAULT '{}',
    tracks TEXT NOT NULL DEFAULT '[]',
    -- When the catalog was last asked to fill in artwork and tracks for an imported album.
    enriched_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE recs (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- NULL: for everyone else in the group, each on their own day.
    to_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
    album_id TEXT NOT NULL REFERENCES albums(id),
    note TEXT NOT NULL DEFAULT '',
    position REAL NOT NULL,
    withdrawn_at TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX recs_group_sender ON recs(group_id, sender_id, position);
  CREATE TABLE deliveries (
    id TEXT PRIMARY KEY,
    rec_id TEXT NOT NULL REFERENCES recs(id) ON DELETE CASCADE,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day_key TEXT NOT NULL,
    delivered_at TEXT NOT NULL,
    notified_at TEXT,
    listened_at TEXT,
    rating INTEGER,
    review TEXT NOT NULL DEFAULT '',
    favorite_tracks TEXT NOT NULL DEFAULT '[]',
    reviewed_at TEXT,
    comments_read_at TEXT,
    -- 1 for history brought over from the old Airtable app, where two albums could share a day.
    imported INTEGER NOT NULL DEFAULT 0,
    UNIQUE (rec_id, user_id)
  );
  CREATE UNIQUE INDEX deliveries_one_a_day ON deliveries(group_id, user_id, day_key) WHERE imported = 0;
  CREATE INDEX deliveries_user ON deliveries(user_id, day_key);
  CREATE TABLE comments (
    id TEXT PRIMARY KEY,
    rec_id TEXT NOT NULL REFERENCES recs(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX comments_rec ON comments(rec_id, created_at);
  CREATE TABLE push_tokens (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL
  );
  CREATE INDEX push_tokens_user ON push_tokens(user_id);
  `,
  `
  -- How a group's albums go out ('each' or 'club', shared/types.ts GroupMode) and how often
  -- ('daily', 'weekdays' or 'weekly' on weekly_day, 0 for Sunday; shared/day.ts Cadence).
  ALTER TABLE groups ADD COLUMN mode TEXT NOT NULL DEFAULT 'each';
  ALTER TABLE groups ADD COLUMN cadence TEXT NOT NULL DEFAULT 'daily';
  ALTER TABLE groups ADD COLUMN weekly_day INTEGER NOT NULL DEFAULT 1;
  -- An album club's pick for each album day: every member whose day it is gets this rec.
  CREATE TABLE club_days (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    day_key TEXT NOT NULL,
    rec_id TEXT NOT NULL REFERENCES recs(id) ON DELETE CASCADE,
    PRIMARY KEY (group_id, day_key)
  );
  CREATE INDEX club_days_rec ON club_days(rec_id);
  `,
  `
  -- Podcast episodes travel as albums of kind 'episode' (shared/types.ts AlbumKind): artist holds
  -- the show's name, and these hold what only an episode has.
  ALTER TABLE albums ADD COLUMN kind TEXT NOT NULL DEFAULT 'album';
  ALTER TABLE albums ADD COLUMN apple_episode_id TEXT;
  ALTER TABLE albums ADD COLUMN show_id TEXT;
  ALTER TABLE albums ADD COLUMN released TEXT;
  ALTER TABLE albums ADD COLUMN duration_ms INTEGER;
  ALTER TABLE albums ADD COLUMN description TEXT;
  CREATE UNIQUE INDEX albums_apple_episode ON albums(apple_episode_id) WHERE apple_episode_id IS NOT NULL;
  -- What a group sends each other: 'albums', 'episodes' or 'both' (GroupShares).
  ALTER TABLE groups ADD COLUMN shares TEXT NOT NULL DEFAULT 'albums';
  -- Where someone listens to podcasts (PodcastService); NULL follows their music service.
  ALTER TABLE users ADD COLUMN podcast_service TEXT;
  `,
  `
  -- 0 when a group doesn't use star ratings: notes and comments only. Ratings already given are
  -- kept, just not shown, so turning ratings back on brings them back.
  ALTER TABLE groups ADD COLUMN ratings INTEGER NOT NULL DEFAULT 1;
  `,
  `
  -- 0 when someone doesn't want the evening-before reminder that their pick is due (nudges.ts).
  ALTER TABLE users ADD COLUMN nudges INTEGER NOT NULL DEFAULT 1;
  -- One reminder per person, group and album day it's for, however often the timer runs.
  CREATE TABLE nudges_sent (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    day_key TEXT NOT NULL,
    sent_at TEXT NOT NULL,
    PRIMARY KEY (user_id, group_id, day_key)
  );
  `,
  `
  -- Videos and mixes (albums of kind 'video' and 'mix'): the page they live on, once.
  ALTER TABLE albums ADD COLUMN external_key TEXT;
  CREATE UNIQUE INDEX albums_external_key ON albums(external_key) WHERE external_key IS NOT NULL;
  -- What a group shares is now a set, stored as a list ('albums,episodes'): 'both' becomes both.
  UPDATE groups SET shares = 'albums,episodes' WHERE shares = 'both';
  `,
  `
  -- A group's admins change how it works, rename it, make new invite links, remove people and
  -- make others admins. Whoever started each group so far is its first.
  ALTER TABLE members ADD COLUMN admin INTEGER NOT NULL DEFAULT 0;
  UPDATE members SET admin = 1 WHERE user_id = (SELECT created_by FROM groups WHERE groups.id = members.group_id);
  `,
  `
  -- What a pick means to its sender, and the tracks they love most (JSON list of 'disc-number').
  ALTER TABLE recs ADD COLUMN meaning TEXT NOT NULL DEFAULT '';
  ALTER TABLE recs ADD COLUMN favorite_tracks TEXT NOT NULL DEFAULT '[]';
  `,
  `
  -- 1 while an album club's admins have paused it: no pick goes out and no turn passes, and
  -- everything lined up stays queued (drops.ts deliverDue). Only ever set on a club.
  ALTER TABLE groups ADD COLUMN paused INTEGER NOT NULL DEFAULT 0;
  `,
  `
  -- A key that opens GET /status and nothing else, for another app (dundundun) to read what's due.
  -- Only its hash is stored; one per person, made and revoked in Settings.
  ALTER TABLE users ADD COLUMN status_key_hash TEXT;
  CREATE UNIQUE INDEX users_status_key ON users(status_key_hash) WHERE status_key_hash IS NOT NULL;
  `,
  `
  -- Blocking someone hides what they write and send from the person who blocked them (moderation.ts).
  -- The blocked person isn't told.
  CREATE TABLE blocks (
    blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id)
  );
  CREATE INDEX blocks_blocked ON blocks(blocked_id);
  -- What someone reported. No foreign keys: a report outlives the account it names, with the words
  -- it was about copied into excerpt, since the comment may be deleted afterward.
  CREATE TABLE reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL,
    subject_id TEXT,
    kind TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    excerpt TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
  `,
  `
  -- Reports go to the admins of the group they came from, who can mark one handled.
  ALTER TABLE reports ADD COLUMN group_id TEXT;
  ALTER TABLE reports ADD COLUMN resolved_at TEXT;
  CREATE INDEX reports_group ON reports(group_id) WHERE resolved_at IS NULL;
  `,
  `
  -- What someone has been playing in Apple Music, kept only while share_listening is on (listening.ts).
  -- albums is a JSON list of ListeningAlbum; turning sharing off deletes the row.
  ALTER TABLE users ADD COLUMN share_listening INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE listening (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    albums TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  `,
  `
  -- A podcast episode's transcript, fetched from the show's feed the first time someone opens it
  -- (transcripts.ts). lines is a JSON list of TranscriptLine, '[]' when the show lists none (looked
  -- for again after a week). A comment can pin a moment of the episode: where, and the words said there,
  -- copied from the transcript so they stay with the comment.
  CREATE TABLE transcripts (
    album_id TEXT PRIMARY KEY REFERENCES albums(id) ON DELETE CASCADE,
    lines TEXT NOT NULL,
    checked_at TEXT NOT NULL
  );
  ALTER TABLE comments ADD COLUMN moment_at REAL;
  ALTER TABLE comments ADD COLUMN moment_text TEXT;
  ALTER TABLE users ADD COLUMN show_transcripts INTEGER NOT NULL DEFAULT 1;
  `,
  `
  -- A line the sender loves from each of their favorite tracks: a JSON object of trackKey to the line they typed.
  ALTER TABLE recs ADD COLUMN favorite_lines TEXT NOT NULL DEFAULT '{}';
  `,
  `
  -- A review being written: a JSON {rating, note, favoriteTracks} the person's own screens show in place of
  -- the rating, review and favorite_tracks columns, which are what everyone else sees and only change when
  -- they submit. NULL when nothing is waiting to be submitted.
  ALTER TABLE deliveries ADD COLUMN draft TEXT;
  `,
  `
  -- Their avatar: a circle color and an emoji, each NULL until they pick one (shared/avatar.ts lists what's allowed).
  ALTER TABLE users ADD COLUMN avatar_color TEXT;
  ALTER TABLE users ADD COLUMN avatar_emoji TEXT;
  `,
  `
  -- The color shown beside a club's name, one of shared/clubColor.ts CLUB_COLORS. NULL until an admin
  -- chooses: the app then picks one from the club's id (clubColor).
  ALTER TABLE groups ADD COLUMN color TEXT;
  `,
  `
  -- The cover's main colors, which the album's pages are drawn in (shared/albumColors.ts CoverColors, as
  -- JSON), the artwork they were read from, and when that was last tried. NULL colors with a time are
  -- a cover that couldn't be read (coverColors.ts tries it again later).
  ALTER TABLE albums ADD COLUMN cover_colors TEXT;
  ALTER TABLE albums ADD COLUMN cover_colors_from TEXT;
  ALTER TABLE albums ADD COLUMN cover_colors_at TEXT;
  `,
  `
  -- When someone last left a club or was removed from it: they can still read what the others had written
  -- by then (departures.ts). Anyone who left before this table has no row.
  CREATE TABLE departures (
    group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    left_at TEXT NOT NULL,
    PRIMARY KEY (group_id, user_id)
  );
  `,
  `
  -- App Review's account and the made-up people in its club (review.ts), whose invites sign nobody new up
  -- (mayRequestCode in auth.ts). Every sign-in to that account marks it again; this marks what is there now.
  ALTER TABLE users ADD COLUMN review INTEGER NOT NULL DEFAULT 0;
  UPDATE users SET review = 1 WHERE email IN ('demo-maya@recordmendations.invalid', 'demo-theo@recordmendations.invalid')
    OR (name = 'App Review' AND id IN (
      SELECT m.user_id FROM members m JOIN groups g ON g.id = m.group_id JOIN users u ON u.id = g.created_by
      WHERE u.email = 'demo-maya@recordmendations.invalid'));
  `,
  `
  -- The album a report is about, kept with it: a comment's is only on the comment, which may be gone by the
  -- time an admin looks, and they're shown what was written only once that album has reached them.
  ALTER TABLE reports ADD COLUMN rec_id TEXT;
  UPDATE reports SET rec_id = CASE kind WHEN 'comment' THEN (SELECT rec_id FROM comments WHERE comments.id = target_id) WHEN 'person' THEN NULL ELSE target_id END;
  `,
  `
  -- A pick arrives wrapped in what its sender chose (shared/wrap.ts) and is a surprise until it's opened. Everything
  -- that had arrived before wrapping counts as opened, as does everything for someone who has it turned off.
  ALTER TABLE recs ADD COLUMN wrap TEXT NOT NULL DEFAULT 'paper';
  ALTER TABLE deliveries ADD COLUMN opened_at TEXT;
  UPDATE deliveries SET opened_at = delivered_at;
  ALTER TABLE users ADD COLUMN wrap_picks INTEGER NOT NULL DEFAULT 1;
  `,
  `
  -- Whether pressing play on a pick puts it on the record player (src/ui/turntable), for the picks that play in the app.
  ALTER TABLE users ADD COLUMN record_player INTEGER NOT NULL DEFAULT 1;
  `,
  `
  -- The podcast shows someone follows (follows.ts), and each feed's newest episodes as last read.
  -- seen_at is when the newest episode they've seen came out: later ones are new.
  CREATE TABLE follows (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    feed_url TEXT NOT NULL,
    show_id TEXT,
    title TEXT NOT NULL,
    artist TEXT NOT NULL,
    artwork_url TEXT,
    seen_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE (user_id, feed_url)
  );
  CREATE TABLE feeds (
    url TEXT PRIMARY KEY,
    episodes TEXT NOT NULL,
    checked_at TEXT NOT NULL
  );
  `,
];

export function openDb(path = ':memory:'): DB {
  const db = new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys = ON');
  if (path !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  migrate(db);
  return db;
}

export function migrate(db: DB) {
  const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  for (let i = user_version; i < MIGRATIONS.length; i++) {
    tx(db, () => {
      db.exec(MIGRATIONS[i]);
      db.exec(`PRAGMA user_version = ${i + 1}`);
    });
  }
}

export function tx<T>(db: DB, fn: () => T): T {
  if (db.isTransaction) return fn();
  db.exec('BEGIN IMMEDIATE');
  try {
    const out = fn();
    db.exec('COMMIT');
    return out;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export const newId = () => randomBytes(12).toString('base64url');
export const iso = (d: Date) => d.toISOString();
