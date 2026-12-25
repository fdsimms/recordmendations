/**
 * Podcast transcripts, server side. This finds an episode's transcript through its show's feed
 * (transcriptFetch.ts) the first time someone opens it, and keeps it per album (`transcripts`), so
 * opening an episode never asks the show again. A show with no usable transcript is checked again
 * after a week.
 */
import { lineAt, momentText, type TranscriptLine } from '../../shared/transcript.ts';
import { albumRow, getAlbum } from './albums.ts';
import type { UserRow } from './auth.ts';
import type { Ctx } from './context.ts';
import type { DB } from './db.ts';
import { iso } from './db.ts';
import { HttpError, notFound } from './errors.ts';
import { feedOfKey } from './follows.ts';
import { canSeeRec, recRow } from './views.ts';

const RETRY_AFTER_MS = 7 * 24 * 3_600_000;

/** A transcript stored for an album, if one was ever looked for. */
function stored(db: DB, albumId: string): { lines: TranscriptLine[]; checkedAt: string } | null {
  const row = db.prepare('SELECT lines, checked_at FROM transcripts WHERE album_id = ?').get(albumId) as { lines: string; checked_at: string } | undefined;
  return row ? { lines: JSON.parse(row.lines) as TranscriptLine[], checkedAt: row.checked_at } : null;
}

/** Looks run at once for the same episode (two people opening it) share one fetch. */
const inflight = new Map<string, Promise<TranscriptLine[]>>();

/**
 * The transcript for a pick, for someone who can see it and hasn't turned transcripts off. It is
 * fetched the first time anyone asks, and a miss isn't asked again for a week.
 */
export async function recTranscript(ctx: Ctx, user: UserRow, recId: string): Promise<{ lines: TranscriptLine[] }> {
  const { db } = ctx;
  const rec = recRow(db, recId);
  if (!rec || !canSeeRec(db, rec, user.id)) throw notFound('That album');
  const album = getAlbum(db, rec.album_id);
  if (album.kind !== 'episode' || !user.show_transcripts) return { lines: [] };
  const have = stored(db, album.id);
  if (have && (have.lines.length > 0 || ctx.now().getTime() - new Date(have.checkedAt).getTime() < RETRY_AFTER_MS)) return { lines: have.lines };
  let pending = inflight.get(album.id);
  if (!pending) {
    pending = ctx.music
      .episodeTranscript({ showId: album.showId, title: album.title, audioUrl: album.links.audio ?? null, feedUrl: feedOfKey(albumRow(db, album.id)!.external_key) })
      .then((lines) => {
        db.prepare('INSERT OR REPLACE INTO transcripts (album_id, lines, checked_at) VALUES (?, ?, ?)').run(album.id, JSON.stringify(lines), iso(ctx.now()));
        return lines;
      })
      .catch((e) => {
        // A show that couldn't be reached isn't a show with no transcript: try again next time.
        console.error('transcript lookup failed', album.id, e);
        return [] as TranscriptLine[];
      })
      .finally(() => inflight.delete(album.id));
    inflight.set(album.id, pending);
  }
  return { lines: await pending };
}

/**
 * What a pinned moment says, from the stored transcript, never from what the app sent: the words in
 * a comment are the show's, whatever the request claims. Refuses when there is nothing to pin to.
 */
export function pinnedMoment(db: DB, albumId: string, at: unknown): { at: number; text: string } {
  const seconds = Number(at);
  if (typeof at !== 'number' || !Number.isFinite(seconds) || seconds < 0) throw new HttpError(400, "That moment couldn't be pinned. Pick a line from the transcript.");
  const lines = stored(db, albumId)?.lines ?? [];
  const text = momentText(lines, seconds);
  if (!text || lineAt(lines, seconds) < 0) throw new HttpError(400, "That episode has no transcript to pin a moment from.");
  return { at: Math.round(seconds * 10) / 10, text };
}
