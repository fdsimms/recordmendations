/**
 * Fetching a podcast transcript from a show's feed (shared/transcript.ts says which formats are read).
 * Both the feed and the transcript address come from a third party, so every fetch here goes
 * through `safeGet`, which refuses addresses on this machine's own network (Fly's is one).
 * Kept apart from transcripts.ts so music.ts can use it without importing the views.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import { feedTranscripts, parseTranscript, type TranscriptLine } from '../../shared/transcript.ts';

type Fetch = typeof fetch;
/** Every address a name points to. */
export type Resolve = (host: string) => Promise<string[]>;

const UA = 'Mozilla/5.0 (compatible; Recordmendations transcript fetch)';
const TIMEOUT = 10_000;
const FEED_MAX_BYTES = 12_000_000;
const FILE_MAX_BYTES = 6_000_000;
const HOPS = 4;

/** True for an address that isn't on the public internet. */
export function isPrivateAddress(ip: string): boolean {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1] ?? (isIP(ip) === 4 ? ip : null);
  if (v4) {
    const [a, b] = v4.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  const v6 = ip.toLowerCase();
  return v6 === '::' || v6 === '::1' || v6.startsWith('fc') || v6.startsWith('fd') || /^fe[89ab]/.test(v6) || v6.startsWith('ff');
}

const defaultResolve: Resolve = async (host) => (await lookup(host, { all: true })).map((a) => a.address);

/** Whether a fetch of this address is allowed: http or https on the usual ports, and a public host. */
async function allowed(url: URL, resolve: Resolve): Promise<boolean> {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (url.port && url.port !== '80' && url.port !== '443') return false;
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local') || host.endsWith('.flycast')) return false;
  if (isIP(host)) return !isPrivateAddress(host);
  try {
    const addresses = await resolve(host);
    return addresses.length > 0 && addresses.every((a) => !isPrivateAddress(a));
  } catch {
    return false;
  }
}

async function readCapped(res: Response, max: number): Promise<string> {
  if (!res.body) return (await res.text()).slice(0, max);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < max) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  void reader.cancel().catch(() => undefined);
  const all = new Uint8Array(Math.min(size, max));
  let at = 0;
  for (const c of chunks) {
    const part = c.subarray(0, all.length - at);
    all.set(part, at);
    at += part.length;
    if (at >= all.length) break;
  }
  return new TextDecoder().decode(all);
}

/**
 * One GET of an address a third party gave us: public hosts only, redirects followed by hand so each
 * hop is checked too, the body cut off at `max` bytes. Null on anything unusual.
 * The name is resolved here and again by the fetch, so a host that changes its answer between the
 * two could still slip through; the transcript is only ever read as text and never sent back as is.
 */
export async function safeGet(address: string, deps: { fetch: Fetch; resolve?: Resolve }, max: number, accept: string): Promise<{ text: string; type: string } | null> {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  for (let hop = 0; hop < HOPS; hop++) {
    if (!(await allowed(url, deps.resolve ?? defaultResolve))) return null;
    let res: Response;
    try {
      res = await deps.fetch(url.toString(), { headers: { 'User-Agent': UA, Accept: accept }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT) });
    } catch {
      return null;
    }
    if (res.status >= 300 && res.status < 400) {
      const next = res.headers.get('location');
      try {
        url = new URL(next ?? '', url);
      } catch {
        return null;
      }
      continue;
    }
    if (!res.ok) return null;
    try {
      return { text: await readCapped(res, max), type: (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() };
    } catch {
      return null;
    }
  }
  return null;
}

/** The transcript a show's feed lists for an episode, as lines. Empty when it lists none that can be read. */
export async function fetchTranscript(feedUrl: string, ep: { audioUrl: string | null; title: string }, deps: { fetch: Fetch; resolve?: Resolve }): Promise<TranscriptLine[]> {
  const feed = await safeGet(feedUrl, deps, FEED_MAX_BYTES, 'application/rss+xml, application/xml, text/xml');
  if (!feed) return [];
  // The first two listed are tried; a third copy of the same transcript adds nothing.
  for (const t of feedTranscripts(feed.text, ep).slice(0, 2)) {
    const file = await safeGet(t.url, deps, FILE_MAX_BYTES, `${t.type}, text/plain`);
    if (!file) continue;
    const lines = parseTranscript(file.text, t.type);
    if (lines.length > 0) return lines;
  }
  return [];
}
