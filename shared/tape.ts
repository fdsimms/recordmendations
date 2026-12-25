/**
 * The rules of the two players you wind: the tape deck an episode plays on (src/ui/tape) and the TV a
 * YouTube video plays on (src/ui/tv). How far a turn of a reel or the dial goes, how fast a held key
 * winds, how the tape sits on its two reels, and which pinned comment has come up. Every time is in
 * seconds. No dependencies.
 */

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// ==== Turning ====

/** One turn of a reel, or of the TV's dial. */
export const TURN = 60;
export const secondsTurned = (radians: number) => (radians / (2 * Math.PI)) * TURN;

/** How far a finger went round between two angles, the short way, so crossing the top isn't a whole turn back. */
export function turnBetween(from: number, to: number): number {
  const by = (to - from) % (2 * Math.PI);
  if (by > Math.PI) return by - 2 * Math.PI;
  if (by < -Math.PI) return by + 2 * Math.PI;
  return by;
}

/** Keeps a place inside something that long. A length nobody knows yet (0) only has a start. Never the very last second, where there'd be nothing to hear. */
export const placeIn = (t: number, length: number) => clamp(t, 0, length > 0 ? Math.max(0, length - 1) : Infinity);

/** Seconds of tape a second, for a key held that long: slow enough at first to stop on something, then fast enough to cross even a long episode. */
export const windSpeed = (held: number, length: number) => Math.min(12 + held * 60, Math.max(90, length / 25));

// ==== Catching up ====

/** The player is where it was asked to be when it's this near. */
const ARRIVED = 2;
/** By now a player that's playing somewhere else was moved by something else. */
const GIVE_UP = 6;

/** Whether what's on screen can go back to following the player, after asking it to go to `asked`: until then it still says where it was. */
export const caughtUp = (asked: number, now: { t: number; playing: boolean }, waited: number) => Math.abs(now.t - asked) < ARRIVED || (now.playing && waited > GIVE_UP);

/** Where a player that has just loaded still has to be sent: the place asked for while it couldn't hear, unless it's there. Null for nowhere. */
export const owedSeek = (asked: number | null, t: number): number | null => (asked !== null && Math.abs(t - asked) >= ARRIVED ? asked : null);

/** Whether a player that has stopped had come to the end. Its place is read twice a second, so it's never seen at the very end. */
export const ranOut = (lastSeen: number, length: number) => length > 0 && lastSeen >= length - 5;

// ==== The tape ====

/** The cassette is drawn 310 by 192, with its reels here. */
export const CASSETTE = { width: 310, height: 192 };
export const REELS = [
  { x: 92, y: 112 },
  { x: 218, y: 112 },
] as const;
/** A bare hub, and a hub with all the tape on it. */
export const HUB = 20;
export const FULL = 62;

/** How thick the tape is on each reel, that far in. It covers an area, so a reel shrinks slowly while it's full and quickly near its end. */
export function reelsAt(t: number, length: number): [left: number, right: number] {
  const done = length > 0 ? clamp(t / length, 0, 1) : 0;
  const radius = (share: number) => Math.sqrt(HUB ** 2 + (FULL ** 2 - HUB ** 2) * share);
  return [radius(1 - done), radius(done)];
}

/** What the counter shows: at least "04:09", and hours once there are any. */
export function counterAt(t: number): string {
  const s = Math.max(0, Math.floor(t));
  const two = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return `${h ? `${h}:` : ''}${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
}

// ==== Pinned comments ====

/** How long a pinned comment stays up once the tape has reached it. */
const SHOWN_FOR = 14;

/** The comment to show at that second: the last one the tape has just reached. */
export function commentAt<C extends { moment: { at: number } | null }>(comments: C[], t: number): C | null {
  let found: C | null = null;
  for (const c of comments) if (c.moment && c.moment.at <= t && t < c.moment.at + SHOWN_FOR && (!found || c.moment.at >= found.moment!.at)) found = c;
  return found;
}

/** How near a flag a finger on the line catches on it. */
const CATCH = 9;

/** The second under a finger on the line below the tape, which catches on a pinned comment's flag when it's near one. */
export function onLine(x: number, width: number, length: number, flags: number[]): number {
  const t = placeIn((x / width) * length, length);
  const near = flags.map((f) => ({ f, off: Math.abs((f / length) * width - x) })).sort((a, b) => a.off - b.off)[0];
  return near && near.off <= CATCH ? placeIn(near.f, length) : t;
}
