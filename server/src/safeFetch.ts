/**
 * Fetching an address someone else gave us: a pasted link's page (music.ts), a podcast's feed and
 * transcript (transcriptFetch.ts), an album's cover (coverColors.ts). Every one goes through
 * `safeGet`, which refuses addresses on this machine's own network (Fly's is one) and stops reading
 * at a size limit. The services with a fixed address (Apple's catalog, Spotify's API) don't need it.
 */
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns';
import { isIP, type LookupFunction } from 'node:net';
import { Agent, fetch as undiciFetch } from 'undici';

type Fetch = typeof fetch;
export interface FetchDeps {
  /** `guardedFetch`, or a test's stand-in for it. */
  fetch: Fetch;
}

const UA = 'Mozilla/5.0 (compatible; Recordmendations)';
const TIMEOUT = 10_000;
const HOPS = 4;

/** True for an address that isn't on the public internet, or isn't an address. */
export function isPrivateAddress(ip: string): boolean {
  const version = isIP(ip);
  if (version === 4) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (version !== 6) return true;
  let v6: string;
  try {
    // A URL's host has one spelling for each address: short, lowercase and all in hex ("::ffff:10.0.0.1" becomes "::ffff:a00:1").
    v6 = new URL(`http://[${ip}]`).hostname.slice(1, -1);
  } catch {
    return true; // One with a zone ("fe80::1%eth0") only means something on this machine's own network.
  }
  // An IPv4 address written as IPv6 (::ffff:0:0/96, and 64:ff9b::/96 where a network translates) is the IPv4 one.
  const v4 = /^(?:::ffff|64:ff9b:):([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(v6);
  if (v4) {
    const [hi, lo] = [parseInt(v4[1], 16), parseInt(v4[2], 16)];
    return isPrivateAddress(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  }
  // Public addresses all start 2000 to 3fff. Within that, 2002: and 2001:0: carry an IPv4 address inside, and 2001:db8: is for examples.
  const first = parseInt(v6.split(':')[0] || '0', 16);
  return first < 0x2000 || first > 0x3fff || /^(2002:|2001:(0?:|db8:))/.test(v6);
}

type Lookup = (host: string, options: LookupOptions & { all: true }, done: (err: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void) => void;

/**
 * A `fetch` that only connects to public addresses. The check is inside the connection's own name
 * lookup, so the address checked is the address connected to: a name can't have one answer for the
 * check and another for the request. `lookup` is for tests.
 */
export function makeGuardedFetch(lookup: Lookup = dnsLookup): Fetch {
  // Node asks for one address, or for all of them when it tries IPv4 and IPv6 in turn.
  const publicOnly: LookupFunction = (host, options, done) =>
    lookup(host, { ...options, all: true }, (err, addresses) => {
      if (err) return done(err, '', 0);
      if (!addresses.length || addresses.some((a) => isPrivateAddress(a.address))) return done(Object.assign(new Error('Not a public address'), { code: 'EPRIVATE' }), '', 0);
      if (options.all) done(null, addresses);
      else done(null, addresses[0].address, addresses[0].family);
    });
  const dispatcher = new Agent({ connect: { lookup: publicOnly } });
  // The package's own fetch, since an Agent only works with the version of undici it came from. Same behavior as Node's.
  return ((input: string, init?: object) => undiciFetch(input, { ...init, dispatcher })) as unknown as Fetch;
}

export const guardedFetch = makeGuardedFetch();

/** Whether an address may be asked for at all: http or https on the usual ports, and not a private address or a name for one. */
function allowed(url: URL): boolean {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false;
  if (url.port && url.port !== '80' && url.port !== '443') return false;
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local') || host.endsWith('.flycast')) return false;
  // An address in place of a name is connected to without a lookup, so it's checked here.
  return !isIP(host) || !isPrivateAddress(host);
}

async function readCapped(res: Response, max: number): Promise<Uint8Array> {
  if (!res.body) return new Uint8Array(await res.arrayBuffer()).subarray(0, max);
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
  return all;
}

export interface GetOptions {
  /** The body is cut off at this many bytes. */
  max: number;
  accept: string;
  userAgent?: string;
  /** How many requests to make at most, following redirects. */
  hops?: number;
  /** Ends the whole thing, redirects included. Without one, each request has its own time limit. */
  signal?: AbortSignal;
}

/** What came back, and the address it came from after any redirects. */
export interface Got<Body> {
  body: Body;
  type: string;
  url: string;
}

/**
 * One GET of an address someone else gave us: public hosts only, redirects followed by hand so each
 * hop is checked too, the body cut off at `max` bytes. Null on anything unusual.
 */
export async function safeGetBytes(address: string, deps: FetchDeps, opts: GetOptions): Promise<Got<Uint8Array> | null> {
  try {
    let url = new URL(address);
    for (let hop = 0; hop < (opts.hops ?? HOPS); hop++) {
      if (!allowed(url)) return null;
      url.hash = '';
      const res = await deps.fetch(url.toString(), {
        headers: { 'User-Agent': opts.userAgent ?? UA, Accept: opts.accept },
        redirect: 'manual',
        signal: opts.signal ?? AbortSignal.timeout(TIMEOUT),
      });
      const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (next) {
        void res.body?.cancel().catch(() => undefined);
        url = new URL(next, url);
        continue;
      }
      if (!res.ok) {
        void res.body?.cancel().catch(() => undefined);
        return null;
      }
      return { body: await readCapped(res, opts.max), type: (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase(), url: url.toString() };
    }
  } catch {
    // An address that isn't one, a host that can't be reached or isn't public, a body that stops halfway.
  }
  return null;
}

/** `safeGetBytes`, as text. */
export async function safeGet(address: string, deps: FetchDeps, opts: GetOptions): Promise<Got<string> | null> {
  const got = await safeGetBytes(address, deps, opts);
  return got && { ...got, body: new TextDecoder().decode(got.body) };
}
