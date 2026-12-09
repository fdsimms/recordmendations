import { describe, expect, it } from 'vitest';
import { PocketCasts } from '../src/pocketcasts.ts';

const SHOW = 'f5b97290-0422-012e-f9a0-00163e1b201c';
const BLISS = 'af8af36d-609a-4757-8831-1c5f0a70b5ab';

// The shape of podcast-api.pocketcasts.com/podcast/full/<id>, trimmed.
const list = (episodes: object[]) => JSON.stringify({ podcast: { uuid: SHOW, title: 'Radiolab', episodes } });

function fakePocketCasts(episodes: object[], opts: { showFound?: boolean } = {}) {
  const asked: string[] = [];
  const f = (async (input: string | URL | Request) => {
    const url = String(input);
    asked.push(url);
    if (url.startsWith('https://pca.st/itunes/')) {
      return opts.showFound === false ? new Response('', { status: 404 }) : new Response(null, { status: 302, headers: { location: `https://pocketcasts.com/podcast/radiolab/${SHOW}` } });
    }
    if (url === `https://podcast-api.pocketcasts.com/podcast/full/${SHOW}`) return new Response(list(episodes), { status: 200 });
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
  return { pc: new PocketCasts(f), asked };
}

const bliss = { uuid: BLISS, title: 'Bliss', published: '2026-11-27T15:00:00Z', duration: 3071 };
const other = { uuid: '1c6f19e9-73d9-4b7f-b509-18751d8c6fe7', title: 'The Almost Perfect Match', published: '2026-12-04T15:00:00Z', duration: 2400 };
const want = { title: 'Bliss', released: '2026-11-27', durationMs: 3_071_000 };

describe('finding an episode in Pocket Casts', () => {
  it("links the episode by its show's Pocket Casts id and its own", async () => {
    const { pc } = fakePocketCasts([other, bliss]);
    expect(await pc.episodeLink('152249110', want)).toBe(`https://pca.st/episode/${BLISS}`);
  });

  it('asks about a show once an hour, not for every episode', async () => {
    const { pc, asked } = fakePocketCasts([other, bliss]);
    await pc.episodeLink('152249110', want);
    await pc.episodeLink('152249110', { title: 'The Almost Perfect Match', released: '2026-12-04', durationMs: 2_400_000 });
    expect(asked).toHaveLength(2);
  });

  it('ignores accents, punctuation and case in the title', async () => {
    const { pc } = fakePocketCasts([{ ...bliss, title: 'BLISS!' }]);
    expect(await pc.episodeLink('152249110', want)).toBe(`https://pca.st/episode/${BLISS}`);
  });

  it('tells two episodes with one title apart by the day, then the length', async () => {
    const old = { uuid: '11111111-1111-4111-8111-111111111111', title: 'Bliss', published: '2019-05-01T12:00:00Z', duration: 1800 };
    expect(await fakePocketCasts([old, bliss]).pc.episodeLink('152249110', want)).toBe(`https://pca.st/episode/${BLISS}`);
    expect(await fakePocketCasts([old, bliss]).pc.episodeLink('152249110', { title: 'Bliss', released: null, durationMs: 3_071_000 })).toBe(`https://pca.st/episode/${BLISS}`);
  });

  it('gives no link rather than guess between two episodes it cannot tell apart', async () => {
    const twin = { ...bliss, uuid: '22222222-2222-4222-8222-222222222222', published: '2019-05-01T12:00:00Z', duration: 1800 };
    const { pc } = fakePocketCasts([twin, { ...twin, uuid: '33333333-3333-4333-8333-333333333333', published: '2018-05-01T12:00:00Z' }]);
    expect(await pc.episodeLink('152249110', want)).toBeNull();
  });

  it('gives no link for an episode Pocket Casts does not have yet, or a show it cannot find', async () => {
    expect(await fakePocketCasts([other]).pc.episodeLink('152249110', want)).toBeNull();
    expect(await fakePocketCasts([bliss], { showFound: false }).pc.episodeLink('152249110', want)).toBeNull();
  });

  it('gives no link when Pocket Casts cannot be reached', async () => {
    const pc = new PocketCasts((async () => {
      throw new Error('offline');
    }) as typeof fetch);
    expect(await pc.episodeLink('152249110', want)).toBeNull();
  });
});
