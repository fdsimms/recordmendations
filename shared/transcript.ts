/**
 * Podcast transcripts: reading the ones a show publishes, and following one along with playback.
 * A show lists a transcript for each episode in its feed (the Podcast 2.0 `<podcast:transcript>` tag),
 * as WebVTT, SubRip or JSON. Only formats that say when each line is spoken are used, since the point
 * is following along and jumping to a moment; a plain HTML or text transcript is skipped.
 * Pure, so the rules are tested; the server fetches (server/src/transcripts.ts) and the screens draw.
 */
import { tags } from './tags.ts';

export interface TranscriptLine {
  /** Seconds into the episode. */
  at: number;
  text: string;
}

/** The most lines kept for one episode, and the longest a pinned moment's words get. */
export const TRANSCRIPT_LINES_MAX = 8000;
export const MOMENT_TEXT_MAX = 300;

/** A line reads as one sentence or two, not a two-second fragment, so cues are joined up to this length. */
const LINE_SOFT_MAX = 220;
const LINE_MIN = 40;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** "01:02:03.500", "02:03,500" or "03.5" as seconds, or null. */
function clock(s: string): number | null {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$|^(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(s.trim());
  if (!m) return null;
  if (m[5] !== undefined) return Number(m[5]) + (m[6] ? Number(`0.${m[6]}`) : 0);
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + (m[4] ? Number(`0.${m[4]}`) : 0);
}

/** WebVTT and SubRip: blocks of an optional id, a "start --> end" line, then the words. */
function parseCues(body: string): TranscriptLine[] {
  const out: TranscriptLine[] = [];
  for (const block of body.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    const lines = block.split('\n');
    const i = lines.findIndex((l) => l.includes('-->'));
    if (i < 0) continue;
    const at = clock(lines[i].split('-->')[0].trim().split(/\s+/)[0] ?? '');
    if (at === null) continue;
    const text = decodeEntities(
      lines
        .slice(i + 1)
        .join(' ')
        .replace(/<[^<>]*>/g, '')
        .replace(/\s+/g, ' ')
        .trim(),
    );
    if (text) out.push({ at, text });
  }
  return out;
}

/** The Podcast 2.0 JSON transcript: `{ segments: [{ startTime, body }] }`. */
function parseJson(body: string): TranscriptLine[] {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return [];
  }
  const segments = (data as { segments?: unknown })?.segments;
  if (!Array.isArray(segments)) return [];
  const out: TranscriptLine[] = [];
  for (const s of segments as { startTime?: unknown; body?: unknown }[]) {
    const at = Number(s?.startTime);
    const text = typeof s?.body === 'string' ? s.body.replace(/\s+/g, ' ').trim() : '';
    if (Number.isFinite(at) && at >= 0 && text) out.push({ at, text });
  }
  return out;
}

/** Joins short cues so each line ends at the end of a sentence, or at a readable length. */
export function joinCues(cues: TranscriptLine[]): TranscriptLine[] {
  const out: TranscriptLine[] = [];
  let cur: TranscriptLine | null = null;
  for (const cue of cues) {
    cur = cur ? { at: cur.at, text: `${cur.text} ${cue.text}` } : { ...cue };
    const sentenceEnd = /[.?!…]["'”’)]*$/.test(cur.text);
    if ((sentenceEnd && cur.text.length >= LINE_MIN) || cur.text.length >= LINE_SOFT_MAX) {
      out.push(cur);
      cur = null;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** A transcript file as lines, in time order. Empty when the file isn't a timed transcript. */
export function parseTranscript(body: string, type: string): TranscriptLine[] {
  const t = type.toLowerCase();
  const json = t.includes('json') || (!t.includes('vtt') && !t.includes('subrip') && body.trimStart().startsWith('{'));
  const cues = json ? parseJson(body) : parseCues(body);
  return joinCues(cues.sort((a, b) => a.at - b.at)).slice(0, TRANSCRIPT_LINES_MAX);
}

/** The formats read here, best first: WebVTT, SubRip, JSON. */
const PREFERRED = ['text/vtt', 'application/x-subrip', 'application/srt', 'text/srt', 'application/json'];

export interface FeedTranscript {
  url: string;
  type: string;
}

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag);
  const v = m?.[1] ?? m?.[2];
  return v === undefined ? null : decodeEntities(v);
};

/** A file address without its query or fragment and in lowercase, so the same file matches however a host tracks it. */
export const fileKey = (url: string): string => {
  try {
    const u = new URL(url);
    return `${u.hostname}${u.pathname}`.toLowerCase();
  } catch {
    return url.toLowerCase();
  }
};

const titleKey = (s: string) => decodeEntities(s).replace(/<!\[CDATA\[|\]\]>/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const first = <T>(of: Iterable<T>): T | undefined => {
  for (const x of of) return x;
  return undefined;
};

/**
 * The transcripts a feed lists for one episode, usable ones best first. The episode is found by its
 * audio file, since the feed and the Apple catalog agree on that, or failing that by its title.
 */
export function feedTranscripts(xml: string, ep: { audioUrl: string | null; title: string }): FeedTranscript[] {
  const audio = ep.audioUrl ? fileKey(ep.audioUrl) : null;
  const wanted = titleKey(ep.title);
  let byTitle: string | null = null;
  let hit: string | null = null;
  for (const { body: item } of tags(xml, 'item', true)) {
    const enclosure = first(tags(item, 'enclosure'));
    const url = enclosure ? attr(enclosure.open, 'url') : null;
    if (audio && url && fileKey(url) === audio) {
      hit = item;
      break;
    }
    const title = first(tags(item, 'title', true))?.body;
    if (!byTitle && wanted && title && titleKey(title) === wanted) byTitle = item;
  }
  const item = hit ?? byTitle;
  if (!item) return [];
  const found: FeedTranscript[] = [];
  for (const { open: tag } of tags(item, 'podcast:transcript')) {
    const url = attr(tag, 'url');
    const type = (attr(tag, 'type') ?? '').toLowerCase();
    if (url && PREFERRED.includes(type)) found.push({ url, type });
  }
  return found.sort((a, b) => PREFERRED.indexOf(a.type) - PREFERRED.indexOf(b.type));
}

/** The index of the line being spoken at this second, or -1 before the first one. */
export function lineAt(lines: TranscriptLine[], seconds: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  // A line counts as started a moment early, so the highlight doesn't trail the voice.
  const t = seconds + 0.3;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].at <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/** The words spoken at this second, for a pinned moment; null when the transcript hasn't started yet. */
export function momentText(lines: TranscriptLine[], seconds: number): string | null {
  const i = lineAt(lines, seconds);
  if (i < 0) return null;
  const text = lines[i].text;
  return text.length > MOMENT_TEXT_MAX ? `${text.slice(0, MOMENT_TEXT_MAX - 1).trimEnd()}…` : text;
}
