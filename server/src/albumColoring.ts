/**
 * Keeping each album's cover colors (coverColors.ts reads them, shared/albumColors.ts draws with them).
 * An album is read when it's first looked up, and the minute tick picks up any that were missed: the
 * albums from before this existed, ones whose artwork changed, and ones that couldn't be read.
 */
import type { Ctx } from './context.ts';
import { iso } from './db.ts';

/** A cover that couldn't be read is tried again after this long: its site may have been down. */
const RETRY_AFTER_MS = 7 * 24 * 3_600_000;

export async function colorAlbum(ctx: Ctx, albumId: string): Promise<void> {
  const { db } = ctx;
  try {
    const row = db.prepare('SELECT artwork_url FROM albums WHERE id = ?').get(albumId) as { artwork_url: string | null } | undefined;
    if (!row?.artwork_url) return;
    const colors = await ctx.music.coverColors(row.artwork_url).catch(() => null);
    // Written only if the album still has the artwork that was read.
    db.prepare('UPDATE albums SET cover_colors = ?, cover_colors_from = artwork_url, cover_colors_at = ? WHERE id = ? AND artwork_url = ?').run(
      colors && JSON.stringify(colors),
      iso(ctx.now()),
      albumId,
      row.artwork_url,
    );
  } catch (e) {
    // Colors are decoration: nothing that asks for them may fail because of them.
    console.error('cover colors failed', albumId, e);
  }
}

/** Colors for a few albums that need them, the newest first. */
export async function colorAlbums(ctx: Ctx, limit = 8): Promise<void> {
  const rows = ctx.db
    .prepare(
      `SELECT id FROM albums WHERE artwork_url IS NOT NULL
         AND (cover_colors_from IS NOT artwork_url OR (cover_colors IS NULL AND cover_colors_at < ?))
       ORDER BY rowid DESC LIMIT ?`,
    )
    .all(iso(new Date(ctx.now().getTime() - RETRY_AFTER_MS)), limit) as { id: string }[];
  // Together, so a site that doesn't answer holds the tick up by one timeout and not by several.
  await Promise.all(rows.map(({ id }) => colorAlbum(ctx, id)));
}
