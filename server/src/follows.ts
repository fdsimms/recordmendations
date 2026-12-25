/**
 * The podcast shows someone follows: from the Apple catalog, or by their RSS address. Following only
 * lists a show's episodes and marks the new ones; nothing is sent or lined up by it. A feed is read
 * when its followers look, at most once an hour, and its newest episodes are kept (`feeds`).
 */
import { type FeedEpisode, looksPrivate } from '../../shared/feed.ts';
import type { FollowedEpisode, FollowedShow } from '../../shared/types.ts';
import type { Ctx } from './context.ts';
import { type DB, iso, newId } from './db.ts';
import { HttpError, notFound } from './errors.ts';
import { plainText, type ResolvedAlbum } from './music.ts';

export const FOLLOWS_MAX = 30;
const STALE_MS = 3_600_000;

const PRIVATE = "That looks like a private feed. Sending an episode would share your own key, so only public feeds can be followed.";
const UNREADABLE = "Couldn't read a podcast feed at that address. Check that it's the show's RSS link, then try again.";

interface FollowRow {
  id: string;
  user_id: string;
  feed_url: string;
  show_id: string | null;
  title: string;
  artist: string;
  artwork_url: string | null;
  seen_at: string;
}

interface Kept {
  episodes: FeedEpisode[];
  checkedAt: string;
}

function kept(db: DB, url: string): Kept | null {
  const row = db.prepare('SELECT episodes, checked_at FROM feeds WHERE url = ?').get(url) as { episodes: string; checked_at: string } | undefined;
  return row ? { episodes: JSON.parse(row.episodes) as FeedEpisode[], checkedAt: row.checked_at } : null;
}

function keep(db: DB, url: string, episodes: FeedEpisode[], now: Date): void {
  db.prepare('INSERT OR REPLACE INTO feeds (url, episodes, checked_at) VALUES (?, ?, ?)').run(url, JSON.stringify(episodes), iso(now));
}

/** A feed's episodes, read again when it's been a while. One that can't be read keeps what it had. */
async function episodesOf(ctx: Ctx, url: string): Promise<FeedEpisode[]> {
  const have = kept(ctx.db, url);
  if (have && ctx.now().getTime() - new Date(have.checkedAt).getTime() < STALE_MS) return have.episodes;
  const feed = await ctx.music.podcastFeed(url);
  const episodes = feed?.episodes ?? have?.episodes ?? [];
  keep(ctx.db, url, episodes, ctx.now());
  return episodes;
}

const newest = (episodes: FeedEpisode[]) => episodes.find((e) => e.publishedAt)?.publishedAt ?? '';

function view(row: FollowRow, episodes: FeedEpisode[]): FollowedShow {
  return {
    id: row.id,
    showId: row.show_id,
    title: row.title,
    artist: row.artist,
    artworkUrl: row.artwork_url,
    newCount: episodes.filter((e) => e.publishedAt && e.publishedAt > row.seen_at).length,
  };
}

function followRow(db: DB, userId: string, id: string): FollowRow {
  const row = db.prepare('SELECT * FROM follows WHERE id = ? AND user_id = ?').get(id, userId) as FollowRow | undefined;
  if (!row) throw notFound('That show');
  return row;
}

export async function followedShows(ctx: Ctx, userId: string): Promise<FollowedShow[]> {
  const rows = ctx.db.prepare('SELECT * FROM follows WHERE user_id = ? ORDER BY title COLLATE NOCASE').all(userId) as unknown as FollowRow[];
  const lists = await Promise.all(rows.map((r) => episodesOf(ctx, r.feed_url)));
  return rows.map((r, i) => view(r, lists[i]));
}

export async function followShow(ctx: Ctx, userId: string, input: { showId?: unknown; feedUrl?: unknown }): Promise<FollowedShow> {
  const { db } = ctx;
  const showId = input.showId ? String(input.showId) : null;
  let url: string;
  let listed: { title: string; artist: string; artworkUrl: string | null } | null = null;
  if (showId) {
    const show = await ctx.music.podcastShow(showId);
    if (!show) throw new HttpError(422, "That show has no feed to follow. You can still send its episodes from search.");
    url = show.feedUrl;
    listed = show;
  } else {
    url = String(input.feedUrl ?? '').trim();
    if (!URL.canParse(url) || url.length > 2000) throw new HttpError(400, UNREADABLE);
    if (looksPrivate(url)) throw new HttpError(422, PRIVATE);
  }
  const already = db.prepare('SELECT * FROM follows WHERE user_id = ? AND feed_url = ?').get(userId, url) as FollowRow | undefined;
  if (already) return view(already, await episodesOf(ctx, url));
  const { n } = db.prepare('SELECT COUNT(*) AS n FROM follows WHERE user_id = ?').get(userId) as { n: number };
  if (n >= FOLLOWS_MAX) throw new HttpError(422, `You can follow ${FOLLOWS_MAX} shows. Unfollow one first.`);
  const feed = await ctx.music.podcastFeed(url);
  if (!feed) throw new HttpError(422, UNREADABLE);
  // Apple lists only public shows, so these two checks are for an address someone pasted.
  if (!showId && (feed.blocked || feed.url !== url && looksPrivate(feed.url))) throw new HttpError(422, PRIVATE);
  keep(db, url, feed.episodes, ctx.now());
  const id = newId();
  db.prepare('INSERT OR IGNORE INTO follows (id, user_id, feed_url, show_id, title, artist, artwork_url, seen_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(
    id,
    userId,
    url,
    showId,
    listed?.title ?? feed.title.slice(0, 300),
    listed?.artist ?? (feed.author ?? feed.title).slice(0, 300),
    listed?.artworkUrl ?? feed.artworkUrl,
    newest(feed.episodes),
    iso(ctx.now()),
  );
  const row = db.prepare('SELECT * FROM follows WHERE user_id = ? AND feed_url = ?').get(userId, url) as unknown as FollowRow;
  return view(row, feed.episodes);
}

export function unfollowShow(db: DB, userId: string, id: string): void {
  db.prepare('DELETE FROM follows WHERE id = ? AND user_id = ?').run(id, userId);
  db.prepare('DELETE FROM feeds WHERE url NOT IN (SELECT feed_url FROM follows)').run();
}

/** A followed show's episodes, newest first. Opening it marks them all seen. */
export async function openFollow(ctx: Ctx, userId: string, id: string): Promise<FollowedEpisode[]> {
  const row = followRow(ctx.db, userId, id);
  const episodes = await episodesOf(ctx, row.feed_url);
  const seen = newest(episodes);
  if (seen > row.seen_at) ctx.db.prepare('UPDATE follows SET seen_at = ? WHERE id = ?').run(seen, row.id);
  return episodes.map((e) => ({
    guid: e.guid,
    title: e.title,
    released: e.publishedAt?.slice(0, 10) ?? null,
    durationMs: e.durationMs,
    artworkUrl: e.artworkUrl ?? row.artwork_url,
    isNew: !!e.publishedAt && e.publishedAt > row.seen_at,
  }));
}

/**
 * One followed episode, ready to store. A show from the Apple catalog gets the catalog's episode when
 * it has it, for its Apple Podcasts link; anything else is made from the feed.
 */
export async function followedEpisode(ctx: Ctx, userId: string, id: string, guid: string): Promise<ResolvedAlbum> {
  const row = followRow(ctx.db, userId, id);
  const episode = (await episodesOf(ctx, row.feed_url)).find((e) => e.guid === guid);
  if (!episode) throw new HttpError(404, "That episode isn't in the show's feed anymore. Open the show again.");
  if (row.show_id) {
    // A catalog that can't be reached doesn't stop the send: the feed has all it needs.
    const listed = await ctx.music.catalogEpisode(row.show_id, episode).catch(() => null);
    if (listed) return listed;
  }
  const released = episode.publishedAt?.slice(0, 10) ?? null;
  return {
    kind: 'episode',
    externalKey: feedKey(row.feed_url, episode.guid),
    title: episode.title.slice(0, 500),
    artist: row.title,
    year: released ? Number(released.slice(0, 4)) : null,
    genre: null,
    artworkUrl: episode.artworkUrl ?? row.artwork_url,
    trackCount: null,
    appleId: null,
    showId: row.show_id,
    released,
    durationMs: episode.durationMs,
    description: plainText(episode.notes),
    spotifyId: null,
    links: { audio: episode.audioUrl },
    tracks: [],
  };
}

/** The key an episode made from a feed is stored under, and the feed read back out of it. */
const feedKey = (url: string, guid: string) => `feed:${JSON.stringify([url, guid])}`;
export const feedOfKey = (key: string | null): string | null => (key?.startsWith('feed:') ? (JSON.parse(key.slice(5)) as [string, string])[0] : null);
