/**
 * Bringing over the old Recordmendations history, once, by hand (server/scripts/import-airtable.ts,
 * README.md "Bringing over the old app"): a CSV exported from its Airtable table ("Table 1"),
 * with the columns the old app wrote: Title, Artist, Genre, Recommendee, Spotify link, Spotify ID,
 * Release Date, Recommend Date (M/D/YYYY), Listened?, Review. Each row becomes an album sent by the
 * other person to the Recommendee on its Recommend Date. Importing the same file again adds nothing.
 * Artwork and tracks are filled in afterwards, a few albums a minute (`enrichAlbums`).
 */
import { linksFor } from './albums.ts';
import type { Ctx } from './context.ts';
import { type DB, iso, newId, tx } from './db.ts';
import { HttpError } from './errors.ts';
import { isMember } from './views.ts';
import { matchScore, parseMusicLink } from '../../shared/links.ts';

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(field);
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

/** "4/24/2020" (the old app's format) or "2020-04-24" to a day key. */
export function dayKeyFromDate(raw: string): string | null {
  const t = raw.trim();
  let m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (m) return `${m[3]}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

export interface ImportPlanRow {
  title: string;
  artist: string;
  recommendee: string;
  dayKey: string;
  spotifyId: string | null;
  spotifyLink: string | null;
  year: number | null;
  genre: string | null;
  listened: boolean;
  review: string;
}

export function readAirtableCsv(text: string): { rows: ImportPlanRow[]; people: string[]; skipped: number } {
  const [header, ...data] = parseCsv(text);
  if (!header) throw new HttpError(400, 'That file is empty.');
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name.toLowerCase());
  const c = {
    title: col('Title'),
    artist: col('Artist'),
    recommendee: col('Recommendee'),
    date: col('Recommend Date'),
    spotifyId: col('Spotify ID'),
    spotifyLink: col('Spotify link'),
    release: col('Release Date'),
    genre: col('Genre'),
    listened: col('Listened?'),
    review: col('Review'),
  };
  if (c.title < 0 || c.artist < 0 || c.recommendee < 0 || c.date < 0) {
    throw new HttpError(400, "That file doesn't have the old app's columns (Title, Artist, Recommendee, Recommend Date). Export the Airtable table as a CSV and try again.");
  }
  const rows: ImportPlanRow[] = [];
  let skipped = 0;
  for (const r of data) {
    const get = (i: number) => (i >= 0 ? (r[i] ?? '').trim() : '');
    const dayKey = dayKeyFromDate(get(c.date));
    if (!get(c.title) || !get(c.recommendee) || !dayKey) {
      skipped++;
      continue;
    }
    const link = get(c.spotifyLink) ? parseMusicLink(get(c.spotifyLink)) : null;
    const spotifyId = get(c.spotifyId) || (link?.service === 'spotify' && link.kind === 'album' ? link.id : null);
    const release = dayKeyFromDate(get(c.release));
    rows.push({
      title: get(c.title),
      artist: get(c.artist) || 'Unknown artist',
      recommendee: get(c.recommendee),
      dayKey,
      spotifyId: spotifyId || null,
      spotifyLink: spotifyId ? `https://open.spotify.com/album/${spotifyId}` : null,
      year: release ? Number(release.slice(0, 4)) : null,
      genre: get(c.genre).split(',')[0]?.trim() || null,
      listened: /^(checked|true|yes|1)$/i.test(get(c.listened)) || !!get(c.review),
      review: get(c.review).slice(0, 1000),
    });
  }
  return { rows, people: [...new Set(rows.map((r) => r.recommendee))], skipped };
}

/**
 * Imports the file into a group of two: the Recommendee named in each row gets it, from the other
 * person. `people` maps each name in the file to a member of the group.
 */
export function importAirtable(db: DB, groupId: string, csv: string, people: Record<string, string>, now: Date) {
  const { rows, people: names, skipped } = readAirtableCsv(csv);
  const ids = new Map<string, string>();
  for (const n of names) {
    const id = people[n];
    if (!id || !isMember(db, groupId, id)) throw new HttpError(400, `Say who "${n}" is in this club.`);
    ids.set(n, id);
  }
  const all = [...new Set(ids.values())];
  if (all.length !== 2) throw new HttpError(400, 'The old app was for two people, so pick two different people in the club.');
  let added = 0;
  tx(db, () => {
    for (const r of rows) {
      const to = ids.get(r.recommendee)!;
      const from = all.find((id) => id !== to)!;
      let albumId = r.spotifyId ? (db.prepare('SELECT id FROM albums WHERE spotify_id = ?').get(r.spotifyId) as { id: string } | undefined)?.id : undefined;
      albumId ??= (db.prepare('SELECT id FROM albums WHERE title = ? AND artist = ? AND apple_id IS NULL AND spotify_id IS NULL').get(r.title, r.artist) as { id: string } | undefined)?.id;
      if (!albumId) {
        albumId = newId();
        db.prepare('INSERT INTO albums (id, title, artist, year, genre, spotify_id, links, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
          albumId,
          r.title,
          r.artist,
          r.year,
          r.genre,
          r.spotifyId,
          JSON.stringify(r.spotifyLink ? { spotify: r.spotifyLink } : {}),
          iso(now),
        );
      }
      const dup = db
        .prepare('SELECT 1 FROM deliveries d JOIN recs r ON r.id = d.rec_id WHERE d.user_id = ? AND d.group_id = ? AND d.day_key = ? AND r.album_id = ? AND r.sender_id = ?')
        .get(to, groupId, r.dayKey, albumId, from);
      if (dup) continue;
      const recId = newId();
      const at = `${r.dayKey}T12:00:00.000Z`;
      db.prepare('INSERT INTO recs (id, group_id, sender_id, to_user_id, album_id, note, position, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)').run(recId, groupId, from, to, albumId, '', at);
      db.prepare(
        `INSERT INTO deliveries (id, rec_id, group_id, user_id, day_key, delivered_at, notified_at, opened_at, listened_at, review, reviewed_at, imported)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      ).run(newId(), recId, groupId, to, r.dayKey, at, at, at, r.listened ? at : null, r.review, r.review ? at : null);
      added++;
    }
  });
  return { added, skipped, alreadyThere: rows.length - added };
}

/**
 * Fills in artwork, tracks and the other services' links for albums that came without them (the
 * import), a few at a time so the catalog isn't flooded. An album the catalog doesn't have is tried
 * once; one tried while the catalog was refusing (Apple limits requests a minute) waits for the next
 * run. If the catalog's album is already stored (someone sent it since), the two become one.
 */
export async function enrichAlbums(ctx: Ctx, limit = 5) {
  const { db } = ctx;
  const rows = db.prepare('SELECT id, title, artist, links, spotify_id FROM albums WHERE enriched_at IS NULL LIMIT ?').all(limit) as {
    id: string;
    title: string;
    artist: string;
    links: string;
    spotify_id: string | null;
  }[];
  for (const a of rows) {
    let full: Awaited<ReturnType<Ctx['music']['resolve']>> | null = null;
    let appleId: string | null = null;
    try {
      const found = await ctx.music.search(`${a.artist} ${a.title}`);
      appleId = found.find((c) => matchScore({ title: a.title, artist: a.artist }, c) >= 0.7)?.appleId ?? null;
      if (appleId) full = await ctx.music.resolve({ appleId });
    } catch (e) {
      if (e instanceof HttpError && e.status === 503) return; // Try again next run.
      console.error('enrich failed', a.title, e);
    }
    tx(db, () => {
      db.prepare('UPDATE albums SET enriched_at = ? WHERE id = ?').run(iso(ctx.now()), a.id);
      if (!full || !appleId) return;
      const links = linksFor({ ...full.links, ...JSON.parse(a.links) }, appleId);
      const existing = db.prepare('SELECT id, links, spotify_id FROM albums WHERE apple_id = ?').get(appleId) as { id: string; links: string; spotify_id: string | null } | undefined;
      if (existing) {
        db.prepare('UPDATE recs SET album_id = ? WHERE album_id = ?').run(existing.id, a.id);
        db.prepare('DELETE FROM albums WHERE id = ?').run(a.id);
        db.prepare('UPDATE albums SET links = ?, spotify_id = COALESCE(spotify_id, ?) WHERE id = ?').run(JSON.stringify(linksFor({ ...JSON.parse(existing.links), ...JSON.parse(a.links) }, appleId)), a.spotify_id, existing.id);
        return;
      }
      db.prepare(
        'UPDATE albums SET artwork_url = ?, tracks = ?, track_count = COALESCE(track_count, ?), year = COALESCE(year, ?), genre = COALESCE(genre, ?), apple_id = ?, links = ? WHERE id = ?',
      ).run(full.artworkUrl, JSON.stringify(full.tracks), full.trackCount, full.year, full.genre, appleId, JSON.stringify(links), a.id);
    });
  }
}
