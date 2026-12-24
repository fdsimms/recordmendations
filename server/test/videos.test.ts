import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CatalogMusic } from '../src/music.ts';
import { setup } from './helpers.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

function fakeFetch(routes: [string | RegExp, () => Response][]) {
  const asked: string[] = [];
  const f = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    for (const [match, respond] of routes) if (typeof match === 'string' ? url.startsWith(match) : match.test(url)) return respond();
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { f, asked };
}
const body = (text: string, type = 'application/json') => () => new Response(text, { status: 200, headers: { 'Content-Type': type } });

describe('reading videos and mixes', () => {
  it('reads a YouTube video from its oEmbed answer', async () => {
    const { f, asked } = fakeFetch([['https://www.youtube.com/oembed', body(fixture('youtube-oembed.json'))]]);
    const v = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://youtu.be/QrR_gm6RqCo?si=share' });
    expect(v).toMatchObject({
      kind: 'video',
      title: 'Mac Miller: NPR Music Tiny Desk Concert',
      artist: 'NPR Music',
      externalKey: 'youtube:QrR_gm6RqCo',
      artworkUrl: 'https://i.ytimg.com/vi/QrR_gm6RqCo/hqdefault.jpg',
      links: { other: 'https://www.youtube.com/watch?v=QrR_gm6RqCo' },
    });
    expect(asked[0]).toContain(encodeURIComponent('https://www.youtube.com/watch?v=QrR_gm6RqCo'));
  });

  it('reads a SoundCloud track, keeping "by" out of the title', async () => {
    const { f } = fakeFetch([['https://soundcloud.com/oembed', body(fixture('soundcloud-oembed.json'))]]);
    const m = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://soundcloud.com/forss/flickermood' });
    expect(m).toMatchObject({ kind: 'mix', title: 'Flickermood', artist: 'Forss', artworkUrl: expect.stringContaining('sndcdn.com') });
  });

  it('reads a Mixcloud show', async () => {
    const { f } = fakeFetch([['https://app.mixcloud.com/oembed/', body(fixture('mixcloud-oembed.json'))]]);
    const m = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://www.mixcloud.com/spartacus/party-time/' });
    expect(m).toMatchObject({ kind: 'mix', title: 'Party Time', artist: 'Spartacus', externalKey: 'mixcloud:/spartacus/party-time' });
  });

  it('reads an NTS episode from its page', async () => {
    const { f } = fakeFetch([['https://www.nts.live/', body(fixture('nts-episode.html'), 'text/html')]]);
    const m = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://www.nts.live/shows/floating-points/episodes/floating-points-21st-september-2026' });
    expect(m).toMatchObject({ kind: 'mix', title: 'Floating Points 21st September 2026', artist: 'NTS Radio', artworkUrl: expect.stringContaining('ntslive.co.uk') });
  });

  it('says plainly when a video is gone or private, or a link is a whole profile', async () => {
    const { f } = fakeFetch([['https://www.youtube.com/oembed', () => new Response('Not Found', { status: 404 })]]);
    await expect(new CatalogMusic({ fetch: f }).resolve({ url: 'https://www.youtube.com/watch?v=aaaaaaaaaaa' })).rejects.toThrow("YouTube says that link isn't there, or isn't public.");
    await expect(new CatalogMusic({ fetch: f }).resolve({ url: 'https://www.nts.live/shows/floating-points' })).rejects.toThrow(/whole show on NTS/);
  });
});

describe('sending videos and mixes', () => {
  /** A real CatalogMusic over the fixtures, so the API stores what a YouTube link really resolves to. */
  async function pair() {
    const t = setup();
    const { f } = fakeFetch([['https://www.youtube.com/oembed', body(fixture('youtube-oembed.json'))]]);
    t.ctx.music = Object.assign(t.music, { resolve: (input: { url?: string }) => new CatalogMusic({ fetch: f }).resolve(input) });
    const a = await t.person('Ana');
    const b = await t.person('Ben', { wrapPicks: false });
    const g = await t.group('Us', [a, b]);
    return { t, a, b, g };
  }

  it('turns a video away from a group that only shares albums, saying what it does share', async () => {
    const { t, a, b, g } = await pair();
    const v = (await t.call('POST', '/albums/resolve', a.session, { url: 'https://youtu.be/QrR_gm6RqCo' })).body;
    const res = await t.call('POST', '/recs', a.session, { groupId: g, albumId: v.id, toUserId: b.id });
    expect(res.body.error).toBe("Us only shares albums. Whoever started it can change that on the club's page.");
  });

  it('sends a video to a group that takes them, worded as a video', async () => {
    const { t, a, b, g } = await pair();
    expect((await t.call('PATCH', `/groups/${g}/settings`, a.session, { shares: ['albums', 'videos'] })).body.shares).toEqual(['albums', 'videos']);
    await t.call('PATCH', '/me', b.session, { emailDrops: true });
    const v = (await t.call('POST', '/albums/resolve', a.session, { url: 'https://www.youtube.com/watch?v=QrR_gm6RqCo' })).body;
    // The same video by another link is the same pick.
    expect((await t.call('POST', '/albums/resolve', a.session, { url: 'https://youtu.be/QrR_gm6RqCo' })).body.id).toBe(v.id);
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: v.id, toUserId: b.id });
    expect(t.pusher.sent.find((p) => p.to.includes('Ben'))).toMatchObject({ title: "Today's video from Ana", body: 'Mac Miller: NPR Music Tiny Desk Concert, from NPR Music' });
    const mail = t.mailer.sent.find((m) => m.to === 'ben@example.com' && m.subject.startsWith("Today's video"))!;
    expect(mail.text).toContain('Watch on YouTube: https://www.youtube.com/watch?v=QrR_gm6RqCo');
  });

  it('needs a group to share at least one kind of pick', async () => {
    const { t, a, g } = await pair();
    const res = await t.call('PATCH', `/groups/${g}/settings`, a.session, { shares: [] });
    expect(res.body.error).toBe('Pick at least one: albums, podcast episodes, or videos and mixes.');
  });
});
