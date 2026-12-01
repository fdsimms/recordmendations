import { openDb } from '../src/db.ts';
import { createApp } from '../src/app.ts';
import type { Ctx } from '../src/context.ts';
import { LogMailer } from '../src/mail.ts';
import { LogPusher } from '../src/push.ts';
import type { Music, ResolvedAlbum } from '../src/music.ts';
import type { AlbumCandidate } from '../../shared/types.ts';

/** A catalog with a few made-up albums, so tests never reach the network. */
export class FakeMusic implements Music {
  albums: ResolvedAlbum[] = ['In Rainbows|Radiohead', 'Blue|Joni Mitchell', 'Kind of Blue|Miles Davis', 'Discovery|Daft Punk', 'Rumours|Fleetwood Mac'].map((s, i) => {
    const [title, artist] = s.split('|');
    return {
      title,
      artist,
      year: 1970 + i,
      genre: 'Rock',
      artworkUrl: `https://img.example/${i}.jpg`,
      trackCount: 2,
      appleId: String(1000 + i),
      spotifyId: null,
      links: { appleMusic: `https://music.apple.com/us/album/x/${1000 + i}` },
      tracks: [
        { disc: 1, number: 1, title: 'One', ms: 200000 },
        { disc: 1, number: 2, title: 'Two', ms: 180000 },
      ],
    };
  });
  async search(q: string): Promise<AlbumCandidate[]> {
    return this.albums
      .filter((a) => `${a.artist} ${a.title}`.toLowerCase().includes(q.toLowerCase()))
      .map((a) => ({ appleId: a.appleId, title: a.title, artist: a.artist, year: a.year, artworkUrl: a.artworkUrl, trackCount: a.trackCount, genre: a.genre }));
  }
  async resolve(input: { appleId?: string; url?: string }) {
    const a = this.albums.find((x) => x.appleId === input.appleId || (input.url && input.url.endsWith(x.appleId!)));
    if (!a) throw new Error('not found');
    return a;
  }
}

/** A test clock: starts at noon New York time on Dec 1, 2026, and moves only when told. */
export class Clock {
  t = new Date('2026-12-01T17:00:00Z');
  now = () => this.t;
  set(isoString: string) {
    this.t = new Date(isoString);
  }
  advanceHours(h: number) {
    this.t = new Date(this.t.getTime() + h * 3600_000);
  }
}

export function setup() {
  const db = openDb();
  const clock = new Clock();
  const mailer = new LogMailer(true);
  const pusher = new LogPusher(true);
  const music = new FakeMusic();
  const ctx: Ctx = { db, mailer, pusher, music, webUrl: 'https://app.example/', now: clock.now };
  const app = createApp(ctx);

  async function call<T = any>(method: string, path: string, session?: string, body?: unknown): Promise<{ status: number; body: T }> {
    const res = await app.request(path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as T };
  }

  /** Signs someone in with the code from their email, sets their name, and returns their session and id. */
  async function person(name: string, opts: { timeZone?: string; dropHour?: number } = {}) {
    const email = `${name.toLowerCase()}@example.com`;
    await call('POST', '/auth/code', undefined, { email });
    const code = /code is (\d{6})/.exec(mailer.sent.at(-1)!.text)![1];
    const v = await call('POST', '/auth/verify', undefined, { email, code, timeZone: opts.timeZone ?? 'America/New_York' });
    const session = v.body.session as string;
    const me = await call('PATCH', '/me', session, { name, ...(opts.dropHour !== undefined ? { dropHour: opts.dropHour } : {}) });
    await call('POST', '/push-tokens', session, { token: `ExponentPushToken[${name}]` });
    return { session, id: me.body.id as string, name };
  }

  async function album(appleId: string) {
    return (await call('POST', '/albums/resolve', (await anySession()), { appleId })).body.id as string;
  }
  let helperSession: string | null = null;
  async function anySession() {
    helperSession ??= (await person('Helper')).session;
    return helperSession;
  }

  /** A group with these people in it, the first one having made it. */
  async function group(name: string, people: { session: string }[]) {
    const g = (await call('POST', '/groups', people[0].session, { name })).body;
    for (const p of people.slice(1)) await call('POST', `/invites/${g.inviteCode}/join`, p.session);
    return g.id as string;
  }

  return { db, clock, mailer, pusher, music, ctx, app, call, person, album, group };
}
