/**
 * Reading a podcast's RSS feed, for the shows people follow: what the show is called and its episodes.
 * And telling a private feed (a paid one, whose addresses carry the subscriber's own key) from a public
 * one, since sending an episode hands its audio address to someone else.
 */
import { tags } from './tags.ts';
import { decodeEntities } from './transcript.ts';

export interface FeedEpisode {
  /** The feed's own id for it, or its audio address when the feed gives none. */
  guid: string;
  title: string;
  /** When it came out, as an instant; null when the feed doesn't say. */
  publishedAt: string | null;
  durationMs: number | null;
  audioUrl: string;
  /** The show notes, still as the feed wrote them (HTML or text). */
  notes: string | null;
  artworkUrl: string | null;
}

export interface Feed {
  title: string;
  author: string | null;
  artworkUrl: string | null;
  /** The feed asks not to be listed in directories, which private feeds do. */
  blocked: boolean;
  /** Newest first. */
  episodes: FeedEpisode[];
}

export const FEED_EPISODES_MAX = 50;

const first = (xml: string, name: string, withBody = true) => {
  for (const t of tags(xml, name, withBody)) return t;
  return null;
};

/** A tag's words: CDATA unwrapped, entities decoded (CDATA's own text is left as written). */
const words = (xml: string, name: string): string | null => {
  const body = first(xml, name)?.body.trim();
  if (!body) return null;
  const cdata = /^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(body);
  return (cdata ? cdata[1] : decodeEntities(body)).trim() || null;
};

const attribute = (xml: string, tag: string, name: string): string | null => {
  const open = first(xml, tag, false)?.open;
  if (!open) return null;
  const m = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(open);
  const v = m?.[1] ?? m?.[2];
  return v ? decodeEntities(v).trim() : null;
};

/** An http address as https, which the phone and the web page will load; null when it isn't a web address. */
const secure = (url: string | null): string | null => {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol === 'http:') u.protocol = 'https:';
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
};

/** "3725", "62:05" or "1:02:05", as milliseconds. */
function duration(text: string | null): number | null {
  if (!text || !/^\d+(:\d{1,2}){0,2}(\.\d+)?$/.test(text)) return null;
  const seconds = text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0);
  return seconds > 0 ? Math.round(seconds * 1000) : null;
}

/** The feed, or null when the text isn't a podcast's: no channel, or nothing in it with audio. */
export function parseFeed(xml: string): Feed | null {
  if (!/<rss[\s>]/i.test(xml.slice(0, 2000))) return null;
  // Everything before the first episode is the show's own.
  const start = xml.search(/<item[\s>]/i);
  const head = start < 0 ? xml : xml.slice(0, start);
  const episodes: FeedEpisode[] = [];
  for (const { body: item } of tags(xml, 'item', true)) {
    const audioUrl = secure(attribute(item, 'enclosure', 'url'));
    const type = attribute(item, 'enclosure', 'type');
    const title = words(item, 'title');
    if (!audioUrl || !title || (type && !/^audio\//i.test(type))) continue;
    const date = Date.parse(words(item, 'pubDate') ?? '');
    episodes.push({
      guid: words(item, 'guid') ?? audioUrl,
      title,
      publishedAt: Number.isNaN(date) ? null : new Date(date).toISOString(),
      durationMs: duration(words(item, 'itunes:duration')),
      audioUrl,
      notes: words(item, 'description') ?? words(item, 'itunes:summary'),
      artworkUrl: secure(attribute(item, 'itunes:image', 'href')),
    });
  }
  const title = words(head, 'title');
  if (!title || !episodes.length) return null;
  // Some feeds list oldest first.
  episodes.sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''));
  return {
    title,
    author: words(head, 'itunes:author'),
    artworkUrl: secure(attribute(head, 'itunes:image', 'href') ?? words(first(head, 'image')?.body ?? '', 'url')),
    blocked: /^yes$/i.test(words(head, 'itunes:block') ?? ''),
    episodes: episodes.slice(0, FEED_EPISODES_MAX),
  };
}

const KEY_PARAM = /^(auth|key|api_?key|sig|signature|uid|user|pass|password|pwd)$|token|secret|auth_/i;

/**
 * Whether a feed address visibly carries someone's own key: a sign-in in the address, a key in its
 * query, a "private" path, or any Patreon feed with a query. It can't catch every private feed.
 */
export function looksPrivate(address: string): boolean {
  let u: URL;
  try {
    u = new URL(address);
  } catch {
    return false;
  }
  if (u.username || u.password) return true;
  if ([...u.searchParams.keys()].some((k) => KEY_PARAM.test(k))) return true;
  if (/\/private(\/|$)/i.test(u.pathname)) return true;
  return /(^|\.)patreon\.com$/i.test(u.hostname) && u.search !== '';
}
