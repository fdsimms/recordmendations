/**
 * Talking to the server. The address comes from EXPO_PUBLIC_API_URL (set for each build); without
 * it, development points at the API running on this computer (`npm run dev:api`).
 */
export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');

/** An error whose message was written for a person (the server's own words, or ours). */
export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

let session: string | null = null;
let onSignedOut: (() => void) | null = null;

export function setSession(s: string | null) {
  session = s;
}
export function onSessionExpired(fn: () => void) {
  onSignedOut = fn;
}

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Couldn't reach Recordmendations. Check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    if (res.status === 401 && session) onSignedOut?.();
    throw new ApiError(res.status, data.error ?? 'Something went wrong. Try again in a minute.');
  }
  return data as T;
}

export const get = <T>(path: string) => api<T>('GET', path);
export const post = <T>(path: string, body?: unknown) => api<T>('POST', path, body ?? {});
export const patch = <T>(path: string, body: unknown) => api<T>('PATCH', path, body);
export const put = <T>(path: string, body: unknown) => api<T>('PUT', path, body);
export const del = <T>(path: string) => api<T>('DELETE', path);

export const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : 'Something went wrong. Try again in a minute.');
