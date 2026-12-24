/**
 * Whose request this is, for the limits on signing in (signInLimits.ts, review.ts).
 *
 * Fly's proxy names the caller in `Fly-Client-IP`, and nothing reaches the app there except through
 * that proxy. Anywhere else it is a line any caller can write, a new one each time, so there it is the
 * connection's own address.
 */
import { isIP } from 'node:net';

/** Set by Fly on every machine it runs. */
export const onFly = (env: Record<string, string | undefined> = process.env): boolean => !!env.FLY_APP_NAME;

/**
 * The network a caller is on: their IPv4 address, or the first 56 bits of an IPv6 one, since one home
 * or phone holds a whole block of those. 'unknown' (a connection that has already closed) is one
 * shared caller, which is the strict answer, and nobody is there to read it.
 */
export function callerNetwork(flyClientIp: string | undefined, socketAddress: string | undefined, isFly: boolean): string {
  const named = flyClientIp?.trim();
  const ip = (isFly && named && isIP(named) ? named : socketAddress ?? '').replace(/^::ffff:(?=\d+\.)/i, '');
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return 'unknown';
  const [head, tail] = ip.split('%')[0].split('::').map((part) => (part ? part.split(':') : []));
  const groups = tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  const [a, b, c, d] = groups.map((g) => parseInt(g, 16));
  return `${[a, b, c, d & 0xff00].map((n) => n.toString(16)).join(':')}::/56`;
}
