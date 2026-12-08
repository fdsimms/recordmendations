import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CatalogMusic, guessFromMeta, pageMeta, SpotifyApi } from '../src/music.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');
const lookup = fixture('itunes-lookup-in-rainbows.json');
const search = fixture('itunes-search.json');

/** A fetch that answers from a table of URL prefixes, and records what was asked. */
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
const json = (body: string | object) => () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
const html = (body: string) => () => new Response(body, { status: 200, headers: { 'Content-Type': 'text/html' } });

describe('the Apple catalog', () => {
  it('searches albums with large artwork', async () => {
    const { f, asked } = fakeFetch([['https://itunes.apple.com/search', json(search)]]);
    const results = await new CatalogMusic({ fetch: f }).search('in rainbows');
    expect(results[0]).toMatchObject({ appleId: '1109714933', title: 'In Rainbows', artist: 'Radiohead', year: 2007, trackCount: 10, genre: 'Alternative' });
    expect(results[0].artworkUrl).toMatch(/600x600bb\.jpg$/);
    expect(asked[0]).toContain('entity=album');
  });

  it('reads an album with its tracks and a clean Apple Music link', async () => {
    const { f } = fakeFetch([['https://itunes.apple.com/lookup', json(lookup)]]);
    const a = await new CatalogMusic({ fetch: f }).resolve({ appleId: '1109714933' });
    expect(a.links.appleMusic).toBe('https://music.apple.com/us/album/in-rainbows/1109714933');
    expect(a.tracks.slice(0, 2)).toEqual([
      { disc: 1, number: 1, title: '15 Step', ms: 237293 },
      { disc: 1, number: 2, title: 'Bodysnatchers', ms: expect.any(Number) },
    ]);
  });

  it('finds the album of a pasted Apple Music song link', async () => {
    const track = JSON.parse(lookup).results[1];
    const { f } = fakeFetch([
      [/lookup\?country=US&id=1109715066$/, json({ results: [track] })],
      ['https://itunes.apple.com/lookup', json(lookup)],
    ]);
    const a = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://music.apple.com/us/album/15-step/1109714933?i=1109715066' });
    expect(a.title).toBe('In Rainbows');
  });
});

describe('pasted links from other services', () => {
  it('reads a Spotify page without credentials and keeps the exact Spotify link', async () => {
    const { f } = fakeFetch([
      ['https://open.spotify.com/album/', html('<html><head><title>In Rainbows - Album by Radiohead | Spotify</title><meta property="og:title" content="In Rainbows"></head></html>')],
      ['https://itunes.apple.com/search', json(search)],
      ['https://itunes.apple.com/lookup', json(lookup)],
    ]);
    const a = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK?si=x' });
    expect(a).toMatchObject({ title: 'In Rainbows', appleId: '1109714933', spotifyId: '5vkqYmiPBYLaalcmjujWxK' });
    expect(a.links).toEqual({ appleMusic: 'https://music.apple.com/us/album/in-rainbows/1109714933', spotify: 'https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK' });
  });

  it('matches a Spotify album to Apple by its barcode when it has credentials', async () => {
    const { f, asked } = fakeFetch([
      ['https://accounts.spotify.com/api/token', json({ access_token: 't', expires_in: 3600 })],
      ['https://api.spotify.com/v1/albums/', json({ id: '5vkqYmiPBYLaalcmjujWxK', name: 'In Rainbows', artists: [{ name: 'Radiohead' }], external_ids: { upc: '634904032463' } })],
      [/lookup\?country=US&upc=/, json({ results: [JSON.parse(lookup).results[0]] })],
      ['https://itunes.apple.com/lookup', json(lookup)],
    ]);
    const music = new CatalogMusic({ fetch: f, spotify: new SpotifyApi('id', 'secret', f) });
    const a = await music.resolve({ url: 'https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK' });
    expect(a.appleId).toBe('1109714933');
    expect(a.links.spotify).toBe('https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK');
    expect(asked.some((u) => u.includes('upc=634904032463'))).toBe(true);
  });

  it('reads a pasted Spotify album from its page when the Spotify key no longer works', async () => {
    const { f } = fakeFetch([
      ['https://accounts.spotify.com/api/token', () => new Response('{"error":"invalid_client"}', { status: 400 })],
      ['https://open.spotify.com/album/', html('<html><head><title>In Rainbows - Album by Radiohead | Spotify</title><meta property="og:title" content="In Rainbows"></head></html>')],
      [/lookup\?country=US&id=/, json(lookup)],
      ['https://itunes.apple.com/search', json(search)],
      ['https://itunes.apple.com/lookup', json(lookup)],
    ]);
    const music = new CatalogMusic({ fetch: f, spotify: new SpotifyApi('id', 'secret', f) });
    const a = await music.resolve({ url: 'https://open.spotify.com/album/5vkqYmiPBYLaalcmjujWxK' });
    expect(a).toMatchObject({ title: 'In Rainbows', appleId: '1109714933', spotifyId: '5vkqYmiPBYLaalcmjujWxK' });
  });

  it('keeps a Bandcamp album that the catalog doesn’t have, with its own link and art', async () => {
    const { f } = fakeFetch([
      ['https://someband.bandcamp.com/', html('<meta property="og:title" content="Basement Tapes, by Some Band"><meta property="og:image" content="https://f4.bcbits.com/img/a1.jpg">')],
      ['https://itunes.apple.com/search', json({ results: [] })],
    ]);
    const a = await new CatalogMusic({ fetch: f }).resolve({ url: 'https://someband.bandcamp.com/album/basement-tapes' });
    expect(a).toMatchObject({ title: 'Basement Tapes', artist: 'Some Band', artworkUrl: 'https://f4.bcbits.com/img/a1.jpg', appleId: null });
    expect(a.links).toEqual({ other: 'https://someband.bandcamp.com/album/basement-tapes' });
  });

  it('says plainly when a link has no album on it', async () => {
    const { f } = fakeFetch([]);
    await expect(new CatalogMusic({ fetch: f }).resolve({ url: 'https://example.com/nothing' })).rejects.toThrow(/Search for it by name/);
    await expect(new CatalogMusic({ fetch: f }).resolve({ url: 'in rainbows' })).rejects.toThrow(/doesn't look like a link/);
  });
});

describe('reading page titles', () => {
  const guess = (title: string | null, ogTitle: string | null = null, ogDescription: string | null = null) => guessFromMeta({ title, ogTitle, ogDescription, ogImage: null });
  it('understands each store’s wording', () => {
    expect(guess('Blue - Album by Joni Mitchell | Spotify')).toEqual({ title: 'Blue', artist: 'Joni Mitchell', kind: 'album' });
    expect(guess('A Case of You - song and lyrics by Joni Mitchell | Spotify')).toEqual({ title: 'A Case of You', artist: 'Joni Mitchell', kind: 'track' });
    expect(guess('Blue by Joni Mitchell on Apple Music')).toMatchObject({ title: 'Blue', artist: 'Joni Mitchell' });
    expect(guess(null, 'Blue', 'Joni Mitchell · Album · 1971 · 10 songs')).toEqual({ title: 'Blue', artist: 'Joni Mitchell', kind: 'album' });
    expect(guess(null, 'A Case of You', 'Joni Mitchell · Song · 1971')).toEqual({ title: 'A Case of You', artist: 'Joni Mitchell', kind: 'track' });
  });
  it('decodes entities in tags', () => {
    expect(pageMeta('<meta content="Simon &amp; Garfunkel" property="og:title">').ogTitle).toBe('Simon & Garfunkel');
  });
});

describe('asking the catalog', () => {
  it('reuses a recent answer instead of asking again', async () => {
    const { f, asked } = fakeFetch([['https://itunes.apple.com/search', json(search)]]);
    const music = new CatalogMusic({ fetch: f });
    await music.search('in rainbows');
    await music.search('in rainbows');
    expect(asked).toHaveLength(1);
  });

  it('says the catalog is busy when Apple refuses', async () => {
    const { f } = fakeFetch([['https://itunes.apple.com/search', () => new Response('', { status: 403 })]]);
    await expect(new CatalogMusic({ fetch: f }).search('x')).rejects.toThrow(/didn't answer/);
  });
});
