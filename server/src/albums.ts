/** Albums as stored: one row per album, shared by every rec of it, whoever sent it. */
import type { Album, AlbumKind, Track } from '../../shared/types.ts';
import type { CoverColors } from '../../shared/albumColors.ts';
import { type AlbumLinks, parseMusicLink } from '../../shared/links.ts';
import { type DB, iso, newId } from './db.ts';
import type { ResolvedAlbum } from './music.ts';

export interface AlbumRow {
  id: string;
  title: string;
  artist: string;
  year: number | null;
  genre: string | null;
  artwork_url: string | null;
  track_count: number | null;
  apple_id: string | null;
  spotify_id: string | null;
  links: string;
  tracks: string;
  enriched_at: string | null;
  kind: AlbumKind;
  apple_episode_id: string | null;
  show_id: string | null;
  released: string | null;
  duration_ms: number | null;
  description: string | null;
  cover_colors: string | null;
  external_key: string | null;
}

/**
 * The links an album or episode keeps. One found in Apple's catalog is a single row that every club
 * shares, so it has only the links the services themselves give it: the page one person pasted
 * (`other`) isn't kept for everybody else. One that isn't in the catalog, and a video or mix, is that
 * page, so it keeps it. An Overcast or Pocket Casts episode link saved in `other`, from before they
 * had fields of their own, moves to its field.
 */
export function linksFor(links: AlbumLinks, catalogId: string | null | undefined): AlbumLinks {
  if (!catalogId || !links.other) return links;
  const { other, ...rest } = links;
  const p = parseMusicLink(other);
  const own = p?.kind === 'episode' && (p.service === 'overcast' || p.service === 'pocketCasts') ? p.service : null;
  return own && !rest[own] ? { ...rest, [own]: other } : rest;
}

export function albumFromRow(r: AlbumRow): Album {
  return {
    id: r.id,
    kind: r.kind ?? 'album',
    title: r.title,
    artist: r.artist,
    released: r.released,
    durationMs: r.duration_ms,
    description: r.description,
    showId: r.show_id,
    year: r.year,
    genre: r.genre,
    artworkUrl: r.artwork_url,
    trackCount: r.track_count,
    links: linksFor(JSON.parse(r.links), r.apple_id ?? r.apple_episode_id),
    tracks: JSON.parse(r.tracks) as Track[],
    coverColors: r.cover_colors ? (JSON.parse(r.cover_colors) as CoverColors) : null,
  };
}

export function albumRow(db: DB, id: string): AlbumRow | undefined {
  return db.prepare('SELECT * FROM albums WHERE id = ?').get(id) as AlbumRow | undefined;
}

export function getAlbum(db: DB, id: string): Album {
  return albumFromRow(albumRow(db, id)!);
}

/** A stored album that's complete enough to reuse without asking the catalog again. */
export function cachedAlbum(db: DB, by: { appleId?: string | null; spotifyId?: string | null; appleEpisodeId?: string | null; externalKey?: string | null }): Album | null {
  if (by.externalKey) {
    const item = db.prepare('SELECT * FROM albums WHERE external_key = ?').get(by.externalKey) as AlbumRow | undefined;
    return item ? albumFromRow(item) : null;
  }
  if (by.appleEpisodeId) {
    const ep = db.prepare('SELECT * FROM albums WHERE apple_episode_id = ?').get(by.appleEpisodeId) as AlbumRow | undefined;
    return ep ? albumFromRow(ep) : null;
  }
  const row = by.appleId
    ? (db.prepare('SELECT * FROM albums WHERE apple_id = ?').get(by.appleId) as AlbumRow | undefined)
    : by.spotifyId
      ? (db.prepare('SELECT * FROM albums WHERE spotify_id = ?').get(by.spotifyId) as AlbumRow | undefined)
      : undefined;
  if (!row || (row.kind === 'album' && row.tracks === '[]')) return null;
  return albumFromRow(row);
}

/**
 * Stores a resolved album, or merges it into the row already there for the same Apple or Spotify
 * album: links are added, missing details filled in, nothing already known is thrown away.
 */
export function saveAlbum(db: DB, a: ResolvedAlbum, now: Date): string {
  if (a.kind === 'episode') return saveEpisode(db, a, now);
  if (a.kind === 'video' || a.kind === 'mix') return saveWebItem(db, a, now);
  const existing = (a.appleId ? db.prepare('SELECT * FROM albums WHERE apple_id = ?').get(a.appleId) : undefined) as AlbumRow | undefined;
  const bySpotify = (!existing && a.spotifyId ? db.prepare('SELECT * FROM albums WHERE spotify_id = ?').get(a.spotifyId) : undefined) as AlbumRow | undefined;
  const row = existing ?? bySpotify;
  if (!row) {
    const id = newId();
    db.prepare(
      'INSERT INTO albums (id, title, artist, year, genre, artwork_url, track_count, apple_id, spotify_id, links, tracks, enriched_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    ).run(id, a.title, a.artist, a.year, a.genre, a.artworkUrl, a.trackCount, a.appleId, a.spotifyId, JSON.stringify(linksFor(dropEmpty(a.links), a.appleId)), JSON.stringify(a.tracks), iso(now), iso(now));
    return id;
  }
  const links = linksFor({ ...dropEmpty(JSON.parse(row.links)), ...dropEmpty(a.links) }, row.apple_id ?? a.appleId);
  const spotifyFree = a.spotifyId && !row.spotify_id && !db.prepare('SELECT 1 FROM albums WHERE spotify_id = ?').get(a.spotifyId);
  const appleFree = a.appleId && !row.apple_id && !db.prepare('SELECT 1 FROM albums WHERE apple_id = ?').get(a.appleId);
  db.prepare(
    `UPDATE albums SET
       year = COALESCE(year, ?), genre = COALESCE(genre, ?), track_count = COALESCE(track_count, ?),
       artwork_url = COALESCE(?, artwork_url), links = ?,
       tracks = CASE WHEN tracks = '[]' THEN ? ELSE tracks END,
       spotify_id = COALESCE(spotify_id, ?), apple_id = COALESCE(apple_id, ?), enriched_at = ?
     WHERE id = ?`,
  ).run(
    a.year,
    a.genre,
    a.trackCount,
    a.appleId ? a.artworkUrl : null,
    JSON.stringify(links),
    JSON.stringify(a.tracks),
    spotifyFree ? a.spotifyId : null,
    appleFree ? a.appleId : null,
    iso(now),
    row.id,
  );
  return row.id;
}

/** Adds one link to an album that's already stored, keeping everything else on it. */
export function addAlbumLink(db: DB, id: string, key: keyof AlbumLinks, url: string): void {
  const row = albumRow(db, id);
  if (!row) return;
  db.prepare('UPDATE albums SET links = ? WHERE id = ?').run(JSON.stringify({ ...dropEmpty(JSON.parse(row.links)), [key]: url }), id);
}

function dropEmpty(links: AlbumLinks): AlbumLinks {
  return Object.fromEntries(Object.entries(links).filter(([, v]) => !!v)) as AlbumLinks;
}

/** Stores an episode, or adds links to the one already there (same Apple episode, or same Spotify episode). */
function saveEpisode(db: DB, a: ResolvedAlbum, now: Date): string {
  const row = ((a.appleEpisodeId ? db.prepare('SELECT * FROM albums WHERE apple_episode_id = ?').get(a.appleEpisodeId) : undefined) ??
    (a.spotifyId ? db.prepare('SELECT * FROM albums WHERE spotify_id = ?').get(a.spotifyId) : undefined) ??
    (a.externalKey ? db.prepare('SELECT * FROM albums WHERE external_key = ?').get(a.externalKey) : undefined)) as AlbumRow | undefined;
  if (row) {
    const links = linksFor({ ...dropEmpty(JSON.parse(row.links)), ...dropEmpty(a.links) }, row.apple_episode_id);
    const spotifyFree = a.spotifyId && !row.spotify_id && !db.prepare('SELECT 1 FROM albums WHERE spotify_id = ?').get(a.spotifyId);
    db.prepare('UPDATE albums SET links = ?, spotify_id = COALESCE(spotify_id, ?), artwork_url = COALESCE(artwork_url, ?) WHERE id = ?').run(
      JSON.stringify(links),
      spotifyFree ? a.spotifyId : null,
      a.artworkUrl,
      row.id,
    );
    return row.id;
  }
  const id = newId();
  db.prepare(
    `INSERT INTO albums (id, kind, title, artist, year, genre, artwork_url, spotify_id, apple_episode_id, show_id, released, duration_ms, description, external_key, links, tracks, enriched_at, created_at)
     VALUES (?, 'episode', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
  ).run(
    id,
    a.title,
    a.artist,
    a.year,
    a.genre,
    a.artworkUrl,
    a.spotifyId,
    a.appleEpisodeId ?? null,
    a.showId ?? null,
    a.released ?? null,
    a.durationMs ?? null,
    a.description ?? null,
    a.externalKey ?? null,
    JSON.stringify(linksFor(dropEmpty(a.links), a.appleEpisodeId)),
    iso(now),
    iso(now),
  );
  return id;
}

/** Stores a video or mix once per page it lives on (`external_key`); the same link again reuses it. */
function saveWebItem(db: DB, a: ResolvedAlbum, now: Date): string {
  const row = (a.externalKey ? db.prepare('SELECT id FROM albums WHERE external_key = ?').get(a.externalKey) : undefined) as { id: string } | undefined;
  if (row) return row.id;
  const id = newId();
  db.prepare(
    `INSERT INTO albums (id, kind, title, artist, artwork_url, external_key, links, tracks, enriched_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, '[]', ?, ?)`,
  ).run(id, a.kind, a.title, a.artist, a.artworkUrl, a.externalKey ?? null, JSON.stringify(dropEmpty(a.links)), iso(now), iso(now));
  return id;
}
