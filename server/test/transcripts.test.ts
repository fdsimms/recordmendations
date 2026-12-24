import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { describe, expect, it, onTestFinished } from 'vitest';
import { CatalogMusic } from '../src/music.ts';
import { guardedFetch, isPrivateAddress, makeGuardedFetch } from '../src/safeFetch.ts';
import { fetchTranscript } from '../src/transcriptFetch.ts';
import { setup } from './helpers.ts';

const FEED = `<rss xmlns:podcast="https://podcastindex.org/namespace/1.0"><channel>
<item><title>Colors</title><enclosure url="https://audio.example/0.mp3" type="audio/mpeg"/>
<podcast:transcript url="https://cdn.example/colors.vtt" type="text/vtt"/></item></channel></rss>`;
const VTT = 'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\nSo the thing nobody tells you about colors is that they are made up.\n\n00:00:20.000 --> 00:00:24.000\nWhich is sort of the point of having names for them.';

function fakeFetch(routes: Record<string, () => Response>) {
  const asked: string[] = [];
  const f = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    const hit = Object.entries(routes).find(([k]) => url.startsWith(k));
    return hit ? hit[1]() : new Response('nope', { status: 404 });
  }) as typeof fetch;
  return { f, asked };
}
const ok = (body: string, type = 'text/plain') => () => new Response(body, { status: 200, headers: { 'Content-Type': type } });

const EP = { audioUrl: 'https://audio.example/0.mp3', title: 'Colors' };

describe('fetchTranscript', () => {
  it("reads the transcript an episode's feed lists", async () => {
    const { f } = fakeFetch({ 'https://feeds.example/radiolab': ok(FEED, 'application/rss+xml'), 'https://cdn.example/colors.vtt': ok(VTT, 'text/vtt') });
    const lines = await fetchTranscript('https://feeds.example/radiolab', EP, { fetch: f });
    expect(lines.map((l) => l.at)).toEqual([1, 20]);
  });

  it('gives nothing when the feed lists none for that episode, or its file is not a timed transcript', async () => {
    const { f } = fakeFetch({ 'https://feeds.example/radiolab': ok(FEED), 'https://cdn.example/colors.vtt': ok('Just some words with no times.', 'text/vtt') });
    expect(await fetchTranscript('https://feeds.example/radiolab', EP, { fetch: f })).toEqual([]);
    expect(await fetchTranscript('https://feeds.example/radiolab', { audioUrl: null, title: 'Another' }, { fetch: f })).toEqual([]);
  });

  it('never fetches an address on its own network', async () => {
    const { f, asked } = fakeFetch({ '': ok(FEED) });
    for (const bad of ['http://127.0.0.1/feed', 'http://169.254.169.254/latest', 'https://[::1]/feed', 'https://[::ffff:10.0.0.1]/feed', 'http://2130706433/feed', 'http://localhost/feed', 'https://app.internal/feed', 'ftp://feeds.example/feed', 'https://feeds.example:8080/feed', 'file:///etc/passwd', 'not a url']) {
      expect(await fetchTranscript(bad, EP, { fetch: f })).toEqual([]);
    }
    expect(asked).toEqual([]);
  });

  it('checks each redirect, so a public address cannot send it somewhere private', async () => {
    const { f, asked } = fakeFetch({ 'https://feeds.example/radiolab': () => new Response(null, { status: 302, headers: { Location: 'http://169.254.169.254/latest' } }) });
    expect(await fetchTranscript('https://feeds.example/radiolab', EP, { fetch: f })).toEqual([]);
    expect(asked).toEqual(['https://feeds.example/radiolab']);
  });

  it('follows an ordinary redirect', async () => {
    const { f } = fakeFetch({
      'https://feeds.example/old': () => new Response(null, { status: 301, headers: { Location: 'https://feeds.example/radiolab' } }),
      'https://feeds.example/radiolab': ok(FEED),
      'https://cdn.example/colors.vtt': ok(VTT),
    });
    expect(await fetchTranscript('https://feeds.example/old', EP, { fetch: f })).toHaveLength(2);
  });
});

describe('isPrivateAddress', () => {
  it('recognizes addresses that are not on the public internet', () => {
    for (const a of ['10.1.2.3', '127.0.0.1', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd12::1', 'fe80::1', '::ffff:10.0.0.1']) expect(isPrivateAddress(a), a).toBe(true);
    for (const a of ['93.184.216.34', '172.32.0.1', '8.8.8.8', '2606:4700::1111']) expect(isPrivateAddress(a), a).toBe(false);
  });

  it('reads the IPv4 address inside an IPv6 one, however it is written', () => {
    for (const a of ['::ffff:a00:1', '::FFFF:7F00:1', '0:0:0:0:0:ffff:a9fe:a9fe', '64:ff9b::10.0.0.1']) expect(isPrivateAddress(a), a).toBe(true);
    for (const a of ['::ffff:8.8.8.8', '::ffff:808:808', '64:ff9b::808:808']) expect(isPrivateAddress(a), a).toBe(false);
  });

  it('takes an IPv6 address outside the public range, or anything that is not an address, as private', () => {
    for (const a of ['::', 'fec0::1', 'ff02::1', 'fe80::1%eth0', '2002:a00:1::', '2001:0:a00:1::', '2001::1', '2001:db8::1', '', 'feeds.example', '10.0.0']) expect(isPrivateAddress(a), a).toBe(true);
    for (const a of ['2001:4860:4860::8888', '2a00:1450:4001:81b::200e', '2620:fe::fe']) expect(isPrivateAddress(a), a).toBe(false);
  });
});

describe('guardedFetch', () => {
  /** A server on this machine, and how many requests reached it. */
  async function local() {
    let hits = 0;
    const server = createServer((_, res) => {
      hits++;
      res.end('ok');
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    onTestFinished(() => void server.close());
    return { port: (server.address() as AddressInfo).port, hits: () => hits };
  }

  it('connects to no name that leads to a private address', async () => {
    const { port, hits } = await local();
    expect(await (await fetch(`http://localhost:${port}/`)).text()).toBe('ok');
    await expect(guardedFetch(`http://localhost:${port}/`)).rejects.toMatchObject({ cause: { code: 'EPRIVATE' } });
    for (const answer of [['127.0.0.1'], ['203.0.113.1', '127.0.0.1'], []]) {
      const f = makeGuardedFetch((_host, _options, done) => done(null, answer.map((address) => ({ address, family: 4 }))));
      await expect(f(`http://feeds.example:${port}/`)).rejects.toMatchObject({ cause: { code: 'EPRIVATE' } });
    }
    expect(hits()).toBe(1);
  });

  it('connects to the address it checked, and looks a name up once', async () => {
    const { port, hits } = await local();
    // A documentation address, which nothing answers at, then this machine for any later lookup.
    const answers = ['203.0.113.1', '127.0.0.1'];
    let lookups = 0;
    const f = makeGuardedFetch((_host, _options, done) => done(null, [{ address: answers[lookups++] ?? '127.0.0.1', family: 4 }]));
    await expect(f(`http://feeds.example:${port}/`, { signal: AbortSignal.timeout(300) })).rejects.toThrow();
    expect(lookups).toBe(1);
    expect(hits()).toBe(0);
  });
});

describe('CatalogMusic.episodeTranscript', () => {
  it("finds the show's feed in the catalog and reads the transcript from it", async () => {
    const { f } = fakeFetch({
      'https://itunes.apple.com/lookup': ok(JSON.stringify({ results: [{ wrapperType: 'track', kind: 'podcast', collectionId: 152249110, collectionName: 'Radiolab', artistName: 'WNYC', feedUrl: 'https://feeds.example/radiolab' }] })),
      'https://feeds.example/radiolab': ok(FEED),
      'https://cdn.example/colors.vtt': ok(VTT),
    });
    const music = new CatalogMusic({ fetch: f });
    expect(await music.episodeTranscript({ showId: '152249110', ...EP })).toHaveLength(2);
    expect(await music.episodeTranscript({ showId: null, ...EP })).toEqual([]);
  });
});

async function sentEpisode() {
  const t = setup();
  // Before anyone's drop hour, so what is sent stays lined up.
  t.clock.set('2026-12-01T03:00:00Z');
  const [a, b, c] = [await t.person('Ana'), await t.person('Ben'), await t.person('Cy')];
  const g = await t.group('Us', [a, b]);
  await t.call('PATCH', `/groups/${g}/settings`, a.session, { shares: ['albums', 'episodes'] });
  const rec = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.episode('5000'), toUserId: b.id })).body.id as string;
  t.music.transcripts.set('Colors', [
    { at: 1, text: 'So the thing nobody tells you about colors is that they are made up.' },
    { at: 20, text: 'Which is sort of the point of having names for them.' },
  ]);
  return { t, a, b, c, g, rec };
}

describe('GET /recs/:id/transcript', () => {
  it('fetches once and keeps it', async () => {
    const { t, a, rec } = await sentEpisode();
    const first = await t.call('GET', `/recs/${rec}/transcript`, a.session);
    expect(first.status).toBe(200);
    expect(first.body.lines).toHaveLength(2);
    await t.call('GET', `/recs/${rec}/transcript`, a.session);
    expect(t.music.transcriptCalls).toBe(1);
  });

  it("asks a show with no transcript again only after a week", async () => {
    const { t, a, rec } = await sentEpisode();
    t.music.transcripts.clear();
    expect((await t.call('GET', `/recs/${rec}/transcript`, a.session)).body.lines).toEqual([]);
    t.clock.advanceHours(24 * 3);
    await t.call('GET', `/recs/${rec}/transcript`, a.session);
    expect(t.music.transcriptCalls).toBe(1);
    t.clock.advanceHours(24 * 5);
    await t.call('GET', `/recs/${rec}/transcript`, a.session);
    expect(t.music.transcriptCalls).toBe(2);
  });

  it('is only for people who can see the pick, and a queued one stays a surprise', async () => {
    const { t, b, c, rec } = await sentEpisode();
    // It is lined up for Ben but has not reached him; Cy is not in the group.
    expect((await t.call('GET', `/recs/${rec}/transcript`, b.session)).status).toBe(404);
    expect((await t.call('GET', `/recs/${rec}/transcript`, c.session)).status).toBe(404);
    expect(t.music.transcriptCalls).toBe(0);
  });

  it('asks nothing for someone who turned transcripts off, or for an album', async () => {
    const { t, a, g, rec } = await sentEpisode();
    const rec2 = (await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.album('1000') })).body.id as string;
    expect((await t.call('GET', `/recs/${rec2}/transcript`, a.session)).body.lines).toEqual([]);
    await t.call('PATCH', '/me', a.session, { showTranscripts: false });
    expect((await t.call('GET', '/me', a.session)).body.showTranscripts).toBe(false);
    expect((await t.call('GET', `/recs/${rec}/transcript`, a.session)).body.lines).toEqual([]);
    expect(t.music.transcriptCalls).toBe(0);
  });
});

describe('pinning a moment to a comment', () => {
  it("copies the words from the transcript, not from the request", async () => {
    const { t, a, rec } = await sentEpisode();
    await t.call('GET', `/recs/${rec}/transcript`, a.session);
    const res = await t.call('POST', `/recs/${rec}/comments`, a.session, { body: 'This part', moment: { at: 21.4, text: 'Something I made up' } });
    expect(res.status).toBe(200);
    expect(res.body.comments[0]).toMatchObject({ body: 'This part', moment: { at: 21.4, text: 'Which is sort of the point of having names for them.' } });
  });

  it('allows a moment with nothing typed beside it, but not an empty comment', async () => {
    const { t, a, rec } = await sentEpisode();
    await t.call('GET', `/recs/${rec}/transcript`, a.session);
    expect((await t.call('POST', `/recs/${rec}/comments`, a.session, { body: '', moment: { at: 1 } })).status).toBe(200);
    expect((await t.call('POST', `/recs/${rec}/comments`, a.session, { body: '' })).status).toBe(400);
    expect((await t.call('POST', `/recs/${rec}/comments`, a.session, { body: 'hi' })).body.comments.at(-1).moment).toBeNull();
  });

  it('refuses a moment the transcript does not cover', async () => {
    const { t, a, rec } = await sentEpisode();
    // Nothing stored yet: no transcript to pin from.
    expect((await t.call('POST', `/recs/${rec}/comments`, a.session, { body: 'x', moment: { at: 5 } })).status).toBe(400);
    await t.call('GET', `/recs/${rec}/transcript`, a.session);
    // Before the first line, and not a number.
    expect((await t.call('POST', `/recs/${rec}/comments`, a.session, { body: 'x', moment: { at: 0 } })).status).toBe(400);
    expect((await t.call('POST', `/recs/${rec}/comments`, a.session, { body: 'x', moment: { at: '5' } })).status).toBe(400);
    expect((await t.call('POST', `/recs/${rec}/comments`, a.session, { body: 'x', moment: { at: -3 } })).status).toBe(400);
  });
});
