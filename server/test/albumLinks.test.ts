/** Which links an album keeps: one row is shared by every club that has it. */
import { describe, expect, it } from 'vitest';
import { cachedAlbum, saveAlbum } from '../src/albums.ts';
import { setup } from './helpers.ts';

const PAGE = 'https://records.example/in-rainbows';
const now = new Date('2026-12-01T17:00:00Z');

describe("an album's own link", () => {
  it('is not kept on an album that is in the catalog, whoever pasted it', () => {
    const { db, music } = setup();
    const known = music.albums[0];
    const id = saveAlbum(db, known, now);
    expect(saveAlbum(db, { ...known, links: { ...known.links, other: PAGE, spotify: 'https://open.spotify.com/album/1' } }, now)).toBe(id);
    expect(db.prepare('SELECT links FROM albums WHERE id = ?').get(id)).toEqual({
      links: JSON.stringify({ appleMusic: 'https://music.apple.com/us/album/x/1000', spotify: 'https://open.spotify.com/album/1' }),
    });
    // The same when the pasted link is the first anyone sends of it.
    const first = saveAlbum(db, { ...music.albums[1], links: { ...music.albums[1].links, other: PAGE } }, now);
    expect((db.prepare('SELECT links FROM albums WHERE id = ?').get(first) as { links: string }).links).not.toContain(PAGE);
  });

  it('is not shown when it was saved on a catalog album before', async () => {
    const { db, call, person, album } = setup();
    const ana = await person('Ana');
    const id = await album('1000');
    db.prepare('UPDATE albums SET links = ? WHERE id = ?').run(JSON.stringify({ appleMusic: 'https://music.apple.com/us/album/x/1000', other: PAGE }), id);
    const seen = (await call('GET', `/albums/${id}`, ana.session)).body;
    expect(seen.links).toEqual({ appleMusic: 'https://music.apple.com/us/album/x/1000' });
    expect(cachedAlbum(db, { appleId: '1000' })!.links.other).toBeUndefined();
  });

  it('is kept on an album the catalog does not have, which has no other page', () => {
    const { db, music } = setup();
    const a = { ...music.albums[0], appleId: null, links: { other: 'https://someband.bandcamp.com/album/basement-tapes' } };
    const id = saveAlbum(db, a, now);
    expect((db.prepare('SELECT links FROM albums WHERE id = ?').get(id) as { links: string }).links).toBe(JSON.stringify(a.links));
  });

  it("keeps an episode link from a podcast app in that app's field", async () => {
    const { db, call, person, music, episode } = setup();
    const ana = await person('Ana');
    const ep = music.episodes[0];
    const id = await episode('5000');
    saveAlbum(db, { ...ep, links: { ...ep.links, other: PAGE } }, now);
    expect((db.prepare('SELECT links FROM albums WHERE id = ?').get(id) as { links: string }).links).toBe(JSON.stringify(ep.links));
    // Saved in `other` before Pocket Casts had a field.
    const pc = 'https://pca.st/episode/0b1c2d3e-0000-4000-8000-000000000001';
    db.prepare('UPDATE albums SET links = ? WHERE id = ?').run(JSON.stringify({ ...ep.links, other: pc }), id);
    expect((await call('GET', `/albums/${id}`, ana.session)).body.links).toEqual({ ...ep.links, pocketCasts: pc });
  });
});
