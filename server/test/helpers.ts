import { openDb } from '../src/db.ts';
import { createApp } from '../src/app.ts';
import type { Ctx } from '../src/context.ts';
import { LogMailer } from '../src/mail.ts';
import { LogPusher } from '../src/push.ts';
import type { Music, ResolvedAlbum } from '../src/music.ts';
import type { AlbumCandidate } from '../../shared/types.ts';
import type { CoverColors } from '../../shared/albumColors.ts';
import type { TranscriptLine } from '../../shared/transcript.ts';
import type { Feed } from '../../shared/feed.ts';

/** A catalog with a few made-up albums, so tests never reach the network. */
export class FakeMusic implements Music {
  albums: ResolvedAlbum[] = ['In Rainbows|Radiohead', 'Blue|Joni Mitchell', 'Kind of Blue|Miles Davis', 'Discovery|Daft Punk', 'Rumours|Fleetwood Mac'].map((s, i) => {
    const [title, artist] = s.split('|');
    return {
      kind: 'album' as const,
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
  /** One show with two episodes. */
  episodes: ResolvedAlbum[] = ['Colors', 'Bliss'].map((title, i) => ({
    kind: 'episode' as const,
    title,
    artist: 'Radiolab',
    year: 2026,
    genre: null,
    artworkUrl: `https://img.example/ep${i}.jpg`,
    trackCount: null,
    appleId: null,
    appleEpisodeId: String(5000 + i),
    showId: '152249110',
    released: `2026-11-${20 + i}`,
    durationMs: 3_000_000,
    description: 'An episode.',
    spotifyId: null,
    links: { applePodcasts: `https://podcasts.apple.com/us/podcast/x/id152249110?i=${5000 + i}`, audio: `https://audio.example/${i}.mp3` },
    tracks: [],
  }));
  async searchPodcasts(q: string) {
    const eps = this.episodes.filter((e) => `${e.artist} ${e.title}`.toLowerCase().includes(q.toLowerCase()));
    return {
      shows: q.toLowerCase().includes('radiolab') ? [{ showId: '152249110', title: 'Radiolab', artist: 'WNYC Studios', artworkUrl: null, episodeCount: 2 }] : [],
      episodes: eps.map((e) => ({ episodeId: e.appleEpisodeId!, showId: e.showId!, title: e.title, show: e.artist, released: e.released!, durationMs: e.durationMs!, artworkUrl: e.artworkUrl })),
    };
  }
  /** The transcripts the fake shows publish, by episode title, and how many times one was asked for. */
  transcripts = new Map<string, TranscriptLine[]>();
  transcriptCalls = 0;
  async episodeTranscript(ep: { title: string }) {
    this.transcriptCalls++;
    return this.transcripts.get(ep.title) ?? [];
  }
  /** Feeds by address, and the catalog show's feed. */
  feeds = new Map<string, Feed>();
  async podcastFeed(url: string) {
    const feed = this.feeds.get(url);
    return feed ? { ...feed, url } : null;
  }
  async podcastShow(showId: string) {
    return showId === '152249110' ? { feedUrl: 'https://feeds.example/radiolab', title: 'Radiolab', artist: 'WNYC Studios', artworkUrl: null } : null;
  }
  async catalogEpisode(_showId: string, ep: { title: string }) {
    return this.episodes.find((e) => e.title === ep.title) ?? null;
  }
  /** Colors by artwork address, and the addresses asked about. */
  covers = new Map<string, CoverColors>();
  coverCalls: string[] = [];
  async coverColors(artworkUrl: string) {
    this.coverCalls.push(artworkUrl);
    return this.covers.get(artworkUrl) ?? null;
  }
  /** Episode titles that have a link in Pocket Casts' catalog. */
  pocketCasts = new Map<string, string>();
  async pocketCastsLink(ep: { title: string }) {
    return this.pocketCasts.get(ep.title) ?? null;
  }
  async showEpisodes(showId: string) {
    return (await this.searchPodcasts('radiolab')).episodes.filter((e) => e.showId === showId);
  }
  async search(q: string): Promise<AlbumCandidate[]> {
    return this.albums
      .filter((a) => `${a.artist} ${a.title}`.toLowerCase().includes(q.toLowerCase()))
      .map((a) => ({ appleId: a.appleId, title: a.title, artist: a.artist, year: a.year, artworkUrl: a.artworkUrl, trackCount: a.trackCount, genre: a.genre }));
  }
  async resolve(input: { appleId?: string; url?: string; episodeId?: string }) {
    if (input.episodeId) {
      const ep = this.episodes.find((e) => e.appleEpisodeId === input.episodeId);
      if (!ep) throw new Error('not found');
      return ep;
    }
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

export function setup(opts: { signups?: Ctx['signups']; review?: Ctx['review']; onFly?: boolean } = {}) {
  const db = openDb();
  const clock = new Clock();
  const mailer = new LogMailer(true);
  const pusher = new LogPusher(true);
  const music = new FakeMusic();
  const ctx: Ctx = { db, mailer, pusher, vapidPublicKey: null, music, webUrl: 'https://app.example/', signups: opts.signups ?? { inviteOnly: false, allowed: [] }, review: opts.review ?? null, reportsTo: 'reports@example.com', onFly: opts.onFly ?? false, now: clock.now };
  const app = createApp(ctx);

  /** `from` is where the request comes from: the address Fly's proxy names, or the connection's own. */
  async function call<T = any>(method: string, path: string, session?: string, body?: unknown, from: { fly?: string; socket?: string } = {}): Promise<{ status: number; body: T }> {
    const res = await app.request(
      path,
      {
        method,
        headers: { 'Content-Type': 'application/json', ...(session ? { Authorization: `Bearer ${session}` } : {}), ...(from.fly ? { 'Fly-Client-IP': from.fly } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
      { incoming: { socket: { remoteAddress: from.socket } } },
    );
    return { status: res.status, body: (await res.json()) as T };
  }

  /** Signs someone in with the code from their email, sets their name, and returns their session and id. */
  async function person(name: string, opts: { timeZone?: string; dropHour?: number; /** False for a test about an album once it's open: theirs arrive that way. */ wrapPicks?: boolean } = {}) {
    const email = `${name.toLowerCase()}@example.com`;
    await call('POST', '/auth/code', undefined, { email });
    const code = /code is (\d{6})/.exec(mailer.sent.at(-1)!.text)![1];
    const v = await call('POST', '/auth/verify', undefined, { email, code, timeZone: opts.timeZone ?? 'America/New_York' });
    const session = v.body.session as string;
    const me = await call('PATCH', '/me', session, { name, ...(opts.dropHour !== undefined ? { dropHour: opts.dropHour } : {}), ...(opts.wrapPicks !== undefined ? { wrapPicks: opts.wrapPicks } : {}) });
    await call('POST', '/push-tokens', session, { token: `ExponentPushToken[${name}]` });
    return { session, id: me.body.id as string, name };
  }

  /** Marks everything that has reached them as listened, so the next one isn't held back (`heldPick`). */
  async function listen(person: { id: string }) {
    db.prepare('UPDATE deliveries SET listened_at = ? WHERE user_id = ? AND listened_at IS NULL').run(clock.now().toISOString(), person.id);
  }

  /** Signs in on another device with an account that's already there, and returns that session. */
  async function signInAgain(email: string) {
    await call('POST', '/auth/code', undefined, { email });
    const code = /code is (\d{6})/.exec(mailer.sent.at(-1)!.text)![1];
    return (await call('POST', '/auth/verify', undefined, { email, code })).body.session as string;
  }

  async function album(appleId: string) {
    return (await call('POST', '/albums/resolve', (await anySession()), { appleId })).body.id as string;
  }
  /** A stored episode's id, from FakeMusic's episodes (5000 is Colors, 5001 Bliss). */
  async function episode(episodeId: string) {
    return (await call('POST', '/albums/resolve', (await anySession()), { episodeId, showId: '152249110' })).body.id as string;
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

  return { db, clock, mailer, pusher, music, ctx, app, call, person, listen, signInAgain, album, episode, group };
}
