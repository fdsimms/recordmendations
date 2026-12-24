/**
 * The record player's rules (src/ui/turntable): an album's songs laid out on the sides of a record,
 * where the needle is for a place in one, where the arm sets down when it's let go, and what the arm
 * does when the music moves by itself. Lengths are in the deck's own units, a drawing 358 wide that
 * the app scales. No dependencies.
 */
import type { Track } from './types.ts';

// ==== Songs on sides ====

export interface SideSong {
  /** Its place in the album's track list. */
  index: number;
  /** The second of the side it starts at. */
  at: number;
  /** How long it is, in seconds. */
  length: number;
}

export interface Side {
  /** Which record it's on, for an album of more than one. */
  disc: number;
  songs: SideSong[];
  /** Seconds, all its songs together. */
  length: number;
}

/** A place on a record: which side, and the second of it. */
export interface Spot {
  side: number;
  t: number;
}

/** A song the catalog gives no length for is taken to be as long as the others are, or this. */
const USUAL_LENGTH = 210;

const sideOf = (disc: number, songs: { index: number; length: number }[]): Side => {
  let at = 0;
  const laid = songs.map((s) => {
    const song = { ...s, at };
    at += s.length;
    return song;
  });
  return { disc, songs: laid, length: at };
};

/** An album's sides: each disc is a record, cut between the two songs nearest its middle. One song has one side. */
export function sidesOf(tracks: Pick<Track, 'disc' | 'ms'>[]): Side[] {
  const known = tracks.flatMap((t) => (t.ms && t.ms > 0 ? [t.ms / 1000] : []));
  const usual = known.length ? known.reduce((a, b) => a + b, 0) / known.length : USUAL_LENGTH;
  const discs = new Map<number, { index: number; length: number }[]>();
  tracks.forEach((t, index) => {
    const song = { index, length: t.ms && t.ms > 0 ? t.ms / 1000 : usual };
    discs.set(t.disc, [...(discs.get(t.disc) ?? []), song]);
  });
  return [...discs].flatMap(([disc, songs]) => {
    if (songs.length < 2) return [sideOf(disc, songs)];
    const half = songs.reduce((n, s) => n + s.length, 0) / 2;
    let cut = 1;
    let nearest = Infinity;
    let run = 0;
    songs.slice(0, -1).forEach((s, i) => {
      run += s.length;
      if (Math.abs(run - half) < nearest) {
        nearest = Math.abs(run - half);
        cut = i + 1;
      }
    });
    return [sideOf(disc, songs.slice(0, cut)), sideOf(disc, songs.slice(cut))];
  });
}

/** Something with no songs in it (an episode): one side, one long groove. */
export const oneSide = (seconds: number): Side[] => [sideOf(1, [{ index: 0, length: seconds > 0 ? seconds : USUAL_LENGTH }])];

/** "A", "B", and on through a box set. */
export const sideName = (side: number) => (side < 26 ? String.fromCharCode(65 + side) : String(side + 1));

/** The side after this one, back to the first after the last. */
export const nextSide = (sides: Side[], side: number) => (side + 1) % sides.length;

/** The song under the needle at that second of the side. */
export function songAt(side: Side, t: number): SideSong {
  return side.songs.findLast((s) => s.at <= t) ?? side.songs[0];
}

/** Where on the record a song of the album is, that many seconds into it. Null for a song that isn't on it. */
export function spotOf(sides: Side[], index: number, seconds: number): Spot | null {
  for (const [side, s] of sides.entries()) {
    const song = s.songs.find((x) => x.index === index);
    // A song running past its listed length stays its own until the next one starts.
    if (song) return { side, t: song.at + Math.max(0, Math.min(seconds, song.length - 0.5)) };
  }
  return null;
}

// ==== The arm ====

/** The record's center, the arm's pivot, and how far the needle is from it. */
export const CENTER = { x: 150, y: 175 };
export const PIVOT = { x: 312, y: 46 };
export const ARM = 200;
/** How far from the center the first and last grooves are. */
export const OUTER = 129;
export const INNER = 56;

const REACH = Math.hypot(PIVOT.x - CENTER.x, CENTER.y - PIVOT.y);
const BASE = Math.atan2(PIVOT.x - CENTER.x, CENTER.y - PIVOT.y);

/** The arm's angle, in radians from hanging straight down (its rest), with the needle that far from the center. */
const angleAt = (radius: number) => BASE - Math.acos((REACH ** 2 + ARM ** 2 - radius ** 2) / (2 * REACH * ARM));
const radiusAt = (angle: number) => Math.sqrt(REACH ** 2 + ARM ** 2 - 2 * REACH * ARM * Math.cos(BASE - angle));

export const REST = 0;
/** The arm's angle on the first groove and on the last. */
export const FIRST = angleAt(OUTER);
export const LAST = angleAt(INNER);
/** Let go short of this and the arm goes back to its rest. */
const OFF = FIRST * 0.72;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** How far from the center that second of the side is. */
export const grooveOf = (side: Side, t: number) => OUTER - (OUTER - INNER) * clamp(t / side.length, 0, 1);
export const angleOf = (side: Side, t: number) => angleAt(grooveOf(side, t));
/** Where the needle is, with the arm at that angle. */
export function needleAt(angle: number) {
  // The app also runs this where the arm is drawn, off the main thread (Reanimated). Anywhere else the line means nothing.
  'worklet';
  return { x: PIVOT.x - ARM * Math.sin(angle), y: PIVOT.y + ARM * Math.cos(angle) };
}
/** The angle that points the arm at a finger. */
export const angleToward = (p: { x: number; y: number }) => Math.atan2(PIVOT.x - p.x, Math.max(1, p.y - PIVOT.y));

export interface Aim {
  angle: number;
  /** The second it would play from, or null off the record. */
  t: number | null;
  /** The song whose start it has caught on, by its place on the side. */
  caught: number | null;
}

/** How near the start of a song the needle catches on it. */
const CATCH = 4;
/** One long groove only catches at its very start: there, 4 would be minutes. */
const CATCH_LONG = 1;

/** Where the arm sets down for a hand holding it at that angle. It catches on the start of a song when it's near one. */
export function aimAt(side: Side, hand: number): Aim {
  if (hand < OFF) return { angle: Math.max(hand, REST - 0.06), t: null, caught: null };
  const angle = clamp(hand, FIRST, LAST);
  const at = radiusAt(angle);
  const perSecond = (OUTER - INNER) / side.length;
  const reach = side.songs.length > 1 ? CATCH : CATCH_LONG;
  for (const [i, song] of side.songs.entries()) {
    const past = grooveOf(side, song.at) - at;
    // Never more than a third of a song to either side, so a short one still has a middle to land in.
    const room = past >= 0 ? song.length : (side.songs[i - 1]?.length ?? Infinity);
    if (Math.abs(past) <= Math.min(reach, (room * perSecond) / 3)) return { angle: angleOf(side, song.at), t: song.at, caught: i };
  }
  // Not the very last second, where there'd be nothing to hear.
  return { angle, t: clamp((OUTER - at) / perSecond, 0, Math.max(0, side.length - 5)), caught: null };
}

// ==== Following the music ====

/** What the music is doing. `spot` is null when it's playing a song the album doesn't list. */
export interface Playing {
  spot: Spot | null;
  playing: boolean;
}

export type Step =
  | { do: 'nothing' }
  /** Lift the needle where it is. */
  | { do: 'lift' }
  /** Something else is on, or nothing: back to its rest. */
  | { do: 'home' }
  /** The last side has played through. */
  | { do: 'end' }
  /** Creep along with it. */
  | { do: 'follow'; spot: Spot }
  /** It has jumped: carry the needle there. */
  | { do: 'swing'; spot: Spot }
  /** It has gone on to another side: turn the record over. */
  | { do: 'turn'; spot: Spot };

/** Stopping this near the end of the last side is the end of it. The place is read twice a second, so it's never seen at the very end. */
const NEARLY = 5;
/** The needle keeps up by itself with anything less than this. */
const JUMP = 4;

/** What the arm does, given what it shows (`on` is the needle down) and what the music is now doing: a song ends, someone skips from the lock screen, the album runs out. */
export function nextStep(shown: Spot & { on: boolean }, now: Playing | null, sides: Side[]): Step {
  if (!now?.playing) {
    if (!shown.on) return now?.spot?.side === shown.side && now.spot.t !== shown.t ? { do: 'follow', spot: now.spot } : { do: 'nothing' };
    const last = shown.side === sides.length - 1 && shown.t >= sides[shown.side].length - NEARLY;
    // Paused there by hand, it stays where it was. Run out, the player lets go of the album or goes back to its start.
    const stayed = now?.spot && now.spot.side === shown.side && now.spot.t >= shown.t - 1;
    if (last && !stayed) return { do: 'end' };
    return { do: now ? 'lift' : 'home' };
  }
  const spot = now.spot ?? { side: shown.side, t: shown.t };
  if (spot.side !== shown.side) return { do: 'turn', spot };
  if (!shown.on || Math.abs(spot.t - shown.t) > JUMP) return { do: 'swing', spot };
  return { do: 'follow', spot };
}
