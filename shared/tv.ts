/**
 * What the TV (src/ui/tv) and the page its picture comes from say to each other. The page is
 * public/tv.html, on our own site: it holds YouTube's player and nothing else, so YouTube always sees
 * where it's playing (a player with no address behind it is refused, error 153) and the iPhone and
 * the web play through the same thing. No dependencies.
 */

/** What the video is doing. Times are in seconds, and the length is 0 until it's known. */
export interface TvNow {
  playing: boolean;
  t: number;
  length: number;
  ended: boolean;
}

/** The page's address, playing that YouTube video from that second. */
export const tvPage = (site: string, video: string, from: number) => `${site}tv.html?v=${encodeURIComponent(video)}&t=${Math.floor(Math.max(0, from))}`;

export type TvSays = { now: TvNow } | { failed: number };

const seconds = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** Reads what the page said. Null for anything else, since other things post messages too. */
export function readTv(data: unknown): TvSays | null {
  let m = data;
  if (typeof m === 'string') {
    try {
      m = JSON.parse(m);
    } catch {
      return null;
    }
  }
  if (!m || typeof m !== 'object' || !('tv' in m)) return null;
  const said = m as Record<string, unknown>;
  if (said.tv === 'failed') return { failed: Number(said.code) || 0 };
  if (said.tv !== 'now') return null;
  return { now: { playing: said.playing === true, t: seconds(said.t), length: seconds(said.length), ended: said.ended === true } };
}
