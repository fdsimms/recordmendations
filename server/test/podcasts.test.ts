import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CatalogMusic, guessEpisodeFromMeta, plainText, SpotifyApi } from '../src/music.ts';
import { setup } from './helpers.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const shows = fixture('itunes-podcast-search.json');
const episodes = fixture('itunes-radiolab-episodes.json');
const episodeSearch = fixture('itunes-episode-search.json');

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
const json = (body: string | object) => () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200 });
const html = (body: string) => () => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' } });

describe('finding podcasts in the catalog', () => {
  it('searches shows and episodes together', async () => {
    const { f } = fakeFetch([
      [/entity=podcastEpisode/, json(episodeSearch)],
      [/entity=podcast&/, json(shows)],
    ]);
    const r = await new CatalogMusic({ fetch: f }).searchPodcasts('radiolab');
    expect(r.shows[0]).toMatchObject({ showId: '152249110', title: 'Radiolab', artist: 'WNYC Studios', episodeCount: 877 });
    expect(r.shows[0].artworkUrl).toMatch(/600x600bb\.jpg$/);
    expect(r.episodes.map((e) => e.title)).toEqual(['Colors', 'Bliss']);
  });

  it("lists a show's recent episodes, without the show itself", async () => {
    const { f } = fakeFetch([['https://itunes.apple.com/lookup', json(episodes)]]);
    const list = await new CatalogMusic({ fetch: f }).showEpisodes('152249110');
    expect(list.map((e) => e.title)).toEqual(['Bliss', 'Terminal Delirium', 'There and Back Again']);
    expect(list[0]).toMatchObject({ episodeId: '1000804397805', show: 'Radiolab', released: '2026-11-27', durationMs: 3071000 });
  });

  it('reads an episode with its Apple Podcasts link and audio file', async () => {
    const { f } = fakeFetch([['https://itunes.apple.com/lookup', json(episodes)]]);
    const ep = await new CatalogMusic({ fetch: f }).resolve({ episodeId: '1000804397805', showId: '152249110' });
    expect(ep).toMatchObject({ kind: 'episode', title: 'Bliss', artist: 'Radiolab', showId: '152249110', appleEpisodeId: '1000804397805', tracks: [] });
    expect(ep.links.applePodcasts).toBe('https://podcasts.apple.com/us/podcast/bliss/id152249110?i=1000804397805');
    expect(ep.links.audio).toMatch(/\.mp3/);
    expect(ep.description).toMatch(/^In this deep cut/);
  });

  it('adds the episode\'s Pocket Casts link when its catalog has it', async () => {
    const show = 'f5b97290-0422-012e-f9a0-00163e1b201c';
    const { f } = fakeFetch([
      ['https://itunes.apple.com/lookup', json(episodes)],
      ['https://pca.st/itunes/152249110', () => new Response(null, { status: 302, headers: { location: `https://pocketcasts.com/podcast/radiolab/${show}` } })],
      [`https://podcast-api.pocketcasts.com/podcast/full/${show}`, json({ podcast: { episodes: [{ uuid: 'af8af36d-609a-4757-8831-1c5f0a70b5ab', title: 'Bliss', published: '2026-11-27T15:00:00Z', duration: 3071 }] } })],
    ]);
    const ep = await new CatalogMusic({ fetch: f }).resolve({ episodeId: '1000804397805', showId: '152249110' });
    expect(ep.links.pocketCasts).toBe('https://pca.st/episode/af8af36d-609a-4757-8831-1c5f0a70b5ab');
    expect(ep.links.applePodcasts).toMatch(/podcasts\.apple\.com/);
  });

  it('still reads the episode when Pocket Casts does not answer', async () => {
    const { f } = fakeFetch([['https://itunes.apple.com/lookup', json(episodes)]]);
    const ep = await new CatalogMusic({ fetch: f }).resolve({ episodeId: '1000804397805', showId: '152249110' });
    expect(ep.title).toBe('Bliss');
    expect(ep.links.pocketCasts).toBeUndefined();
  });

  it('keeps a pasted Overcast or Pocket Casts episode link for that app', async () => {
    const { f } = fakeFetch([
      ['https://overcast.fm/+AbCdEfG', html('<html><head><meta property="og:title" content="Bliss — Radiolab"></head></html>')],
      [/entity=podcastEpisode/, json(episodeSearch)],
    ]);
    const ep = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://overcast.fm/+AbCdEfG' });
    expect(ep.links.overcast).toBe('https://overcast.fm/+AbCdEfG');
    expect(ep.links.other).toBeUndefined();
  });

  it('finds a pasted Apple Podcasts episode, by searching when it is older than the show list', async () => {
    const { f } = fakeFetch([
      ['https://itunes.apple.com/lookup', json(episodes)],
      [/entity=podcastEpisode/, json(episodeSearch)],
    ]);
    const ep = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://podcasts.apple.com/us/podcast/colors/id152249110?i=1000115755470' });
    expect(ep.title).toBe('Colors');
  });

  it('turns down a link to a whole show, saying what to do instead', async () => {
    const { f } = fakeFetch([]);
    await expect(new CatalogMusic({ fetch: f }).resolve({ url: 'https://podcasts.apple.com/us/podcast/radiolab/id152249110' })).rejects.toThrow(/whole show/);
  });

  it('matches a Spotify episode to Apple from its page, keeping the exact Spotify link', async () => {
    const { f } = fakeFetch([
      ['https://open.spotify.com/episode/', html('<title>Bliss - Radiolab | Podcast on Spotify</title>')],
      [/entity=podcastEpisode/, json(episodeSearch)],
    ]);
    const ep = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk' });
    expect(ep).toMatchObject({ title: 'Bliss', spotifyId: '4rOoJ6Egrf8K2IrywzwOMk' });
    expect(ep.links.spotify).toBe('https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk');
    expect(ep.links.applePodcasts).toBeTruthy();
  });

  it('keeps a Spotify-only episode with what its API says', async () => {
    const { f } = fakeFetch([
      ['https://accounts.spotify.com/api/token', json({ access_token: 't', expires_in: 3600 })],
      ['https://api.spotify.com/v1/episodes/', json({ id: 'x'.repeat(22), name: 'A Spotify Exclusive', show: { name: 'Some Show' }, duration_ms: 1200000, release_date: '2026-11-01', images: [{ url: 'https://i.example/a.jpg', width: 640 }] })],
      [/entity=podcastEpisode/, json({ results: [] })],
    ]);
    const music = new CatalogMusic({ fetch: f, spotify: new SpotifyApi('id', 'secret', f) });
    const ep = await music.resolve({ url: `https://open.spotify.com/episode/${'x'.repeat(22)}` });
    expect(ep).toMatchObject({ kind: 'episode', title: 'A Spotify Exclusive', artist: 'Some Show', durationMs: 1200000, released: '2026-11-01', artworkUrl: 'https://i.example/a.jpg' });
  });

  it('reads episode titles from podcast pages, and show notes as plain text', () => {
    const g = (title: string) => guessEpisodeFromMeta({ title, ogTitle: null, ogDescription: null, ogImage: null });
    expect(g('Bliss - Radiolab | Podcast on Spotify')).toEqual({ title: 'Bliss', show: 'Radiolab' });
    expect(g('Bliss — Radiolab — Overcast')).toEqual({ title: 'Bliss', show: 'Radiolab' });
    expect(plainText('<p>One &amp; two</p><p>Three</p>')).toBe('One & two\nThree');
  });
});

describe('sending episodes', () => {
  async function pair() {
    const t = setup();
    const a = await t.person('Ana');
    const b = await t.person('Ben', { wrapPicks: false });
    const g = await t.group('Us', [a, b]);
    return { t, a, b, g };
  }

  it('turns an episode away from an albums-only group, saying who can change that', async () => {
    const { t, a, b, g } = await pair();
    const res = await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.episode('5000'), toUserId: b.id });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Us only shares albums. Whoever started it can change that on the club's page.");
  });

  it('sends an episode once the group takes them, worded as an episode', async () => {
    const { t, a, b, g } = await pair();
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { shares: ['albums', 'episodes'] });
    await t.call('PATCH', '/me', b.session, { emailDrops: true, podcastService: 'overcast' });
    const res = await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.episode('5000'), toUserId: b.id });
    expect(res.body.deliveredNow).toBe(true);
    const today = (await t.call('GET', '/today', b.session)).body.groups[0].today;
    expect(today.album).toMatchObject({ kind: 'episode', title: 'Colors', artist: 'Radiolab', showId: '152249110', durationMs: 3_000_000 });
    expect(t.pusher.sent.find((p) => p.to.includes('Ben'))).toMatchObject({ title: "Today's episode from Ana", body: 'Colors, from Radiolab' });
    const mail = t.mailer.sent.find((m) => m.to === 'ben@example.com' && m.subject.startsWith("Today's episode"))!;
    expect(mail.text).toContain('Open the show in Overcast: https://overcast.fm/itunes152249110');
    expect(mail.text).toContain("Overcast can't open a single episode from a link. Open the show and look for \u201cColors\u201d in its list.");
    expect(mail.text).toContain('Or play it in your browser: https://audio.example/0.mp3');
  });

  it('opens the episode itself for someone on Pocket Casts when its catalog has it', async () => {
    const { t, a, b, g } = await pair();
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { shares: ['albums', 'episodes'] });
    await t.call('PATCH', '/me', b.session, { emailDrops: true, podcastService: 'pocketCasts' });
    // Saved before Pocket Casts had it; picking it again (as the next sender would) finds the link.
    await t.episode('5000');
    t.music.pocketCasts.set('Colors', 'https://pca.st/episode/af8af36d-609a-4757-8831-1c5f0a70b5ab');
    const id = await t.episode('5000');
    await t.call('POST', '/recs', a.session, { groupId: g, albumId: id, toUserId: b.id });
    const mail = t.mailer.sent.find((m) => m.to === 'ben@example.com' && m.subject.startsWith("Today's episode"))!;
    expect(mail.text).toContain('Open it in Pocket Casts: https://pca.st/episode/af8af36d-609a-4757-8831-1c5f0a70b5ab');
    expect(mail.text).not.toContain('look for');
  });

  it('adds the Pocket Casts link to an older episode when it is opened', async () => {
    const { t, a, b, g } = await pair();
    await t.call('PATCH', `/groups/${g}/settings`, a.session, { shares: ['albums', 'episodes'] });
    const sent = await t.call('POST', '/recs', a.session, { groupId: g, albumId: await t.episode('5000'), toUserId: b.id });
    const link = 'https://pca.st/episode/af8af36d-609a-4757-8831-1c5f0a70b5ab';
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today.album.links.pocketCasts).toBeUndefined();
    // Tried once an hour: the first open found nothing, so a second right away doesn't ask again.
    t.music.pocketCasts.set('Colors', link);
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today.album.links.pocketCasts).toBeUndefined();
    t.clock.advanceHours(2);
    expect((await t.call('GET', '/today', b.session)).body.groups[0].today.album.links.pocketCasts).toBe(link);
    expect((await t.call('GET', `/recs/${sent.body.id}`, b.session)).body.album.links.pocketCasts).toBe(link);
  });

  it("keeps a group's setting to the person who started it", async () => {
    const { t, b, g } = await pair();
    expect((await t.call('PATCH', `/groups/${g}/settings`, b.session, { shares: ['episodes'] })).status).toBe(403);
  });

  it('remembers a podcast app, and picks one to match the music service until then', async () => {
    const { t, a } = await pair();
    expect((await t.call('GET', '/me', a.session)).body.podcastService).toBe('spotify');
    await t.call('PATCH', '/me', a.session, { podcastService: 'pocketCasts' });
    expect((await t.call('GET', '/me', a.session)).body.podcastService).toBe('pocketCasts');
    expect((await t.call('PATCH', '/me', a.session, { podcastService: 'winamp' })).status).toBe(400);
  });

  it('searches podcasts and lists a show through the API', async () => {
    const { t, a } = await pair();
    const found = (await t.call('GET', '/podcasts/search?q=radiolab', a.session)).body;
    expect(found.shows[0].title).toBe('Radiolab');
    expect((await t.call('GET', '/podcasts/152249110/episodes', a.session)).body.map((e: { title: string }) => e.title)).toEqual(['Colors', 'Bliss']);
  });
});
