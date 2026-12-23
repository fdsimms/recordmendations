import { encode } from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import type { CoverColors } from '../../shared/albumColors.ts';
import { distance, hexToLab } from '../../shared/color.ts';
import { colorAlbum, colorAlbums } from '../src/albumColoring.ts';
import { colorsOf, readCoverColors } from '../src/coverColors.ts';
import { setup } from './helpers.ts';

type Rgb = [number, number, number];
const NAVY: Rgb = [23, 49, 82];
const PEACH: Rgb = [242, 210, 174];
const near = (hex: string, [r, g, b]: Rgb) => distance(hexToLab(hex), hexToLab(`#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`)) < 0.03;

/** A square picture, colored by where each pixel is. */
function picture(color: (x: number, y: number) => Rgb, size = 100) {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set([...color(x, y), 255], (y * size + x) * 4);
  return { width: size, height: size, data };
}
/** Navy with a peach band along the top fifth. */
const TITANIC = picture((_, y) => (y < 20 ? PEACH : NAVY));
const jpeg = (p: ReturnType<typeof picture>) => new Uint8Array(encode(p, 90).data);

const publicResolve = async () => ['93.184.216.34'];
const serving = (body: Uint8Array | string, asked: string[] = []) =>
  (async (url: string | URL | Request) => {
    asked.push(String(url));
    return new Response(body as BodyInit, { status: 200 });
  }) as typeof fetch;

describe('colorsOf', () => {
  it('finds the main colors, the biggest first, and how much of the bottom edge each is', () => {
    const { swatches, top } = colorsOf(TITANIC);
    expect(swatches.map((s) => [s.share > 0.5, s.edge])).toEqual([[true, 1], [false, 0]]);
    expect(near(swatches[0].hex, NAVY)).toBe(true);
    expect(near(swatches[1].hex, PEACH)).toBe(true);
    expect(near(top, PEACH)).toBe(true);
  });

  it('treats shades of one color as that color', () => {
    expect(colorsOf(picture((x) => [20 + (x % 5), 48 + (x % 4), 80 + (x % 6)])).swatches).toHaveLength(1);
  });
});

describe('readCoverColors', () => {
  it('reads a small copy of the cover', async () => {
    const asked: string[] = [];
    const got = await readCoverColors('https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg', { fetch: serving(jpeg(TITANIC), asked), resolve: publicResolve });
    expect(asked).toEqual(['https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg']);
    expect(near(got!.swatches[0].hex, NAVY)).toBe(true);
  });

  it('gives nothing for a picture that is not a JPEG, or is broken', async () => {
    const read = (body: Uint8Array | string) => readCoverColors('https://img.example/a.jpg', { fetch: serving(body), resolve: publicResolve });
    expect(await read('<html>Not found</html>')).toBeNull();
    expect(await read(jpeg(TITANIC).slice(0, 200))).toBeNull();
  });

  it("refuses an address on this machine's own network", async () => {
    const asked: string[] = [];
    expect(await readCoverColors('http://169.254.169.254/a.jpg', { fetch: serving(jpeg(TITANIC), asked) })).toBeNull();
    expect(asked).toEqual([]);
  });
});

describe("an album's colors", () => {
  const COLORS: CoverColors = { top: '#F2D2AE', swatches: [{ hex: '#173152', share: 1, edge: 1 }] };
  const stored = (t: ReturnType<typeof setup>, id: string) => {
    const r = t.db.prepare('SELECT cover_colors FROM albums WHERE id = ?').get(id) as { cover_colors: string | null };
    return r.cover_colors && JSON.parse(r.cover_colors);
  };

  it('are read when it is first looked up, and sent with it', async () => {
    const t = setup();
    const f = await t.person('Frankie');
    t.music.covers.set('https://img.example/1.jpg', COLORS);
    const id = await t.album('1001');
    await new Promise((r) => setTimeout(r, 0));
    expect((await t.call('GET', `/albums/${id}`, f.session)).body.coverColors).toEqual(COLORS);
  });

  it('are filled in later for albums that have none, once each', async () => {
    const t = setup();
    await t.person('Frankie');
    const id = await t.album('1001');
    await new Promise((r) => setTimeout(r, 0));
    t.db.exec('UPDATE albums SET cover_colors_from = NULL, cover_colors_at = NULL');
    t.music.covers.set('https://img.example/1.jpg', COLORS);
    t.music.coverCalls = [];
    await colorAlbums(t.ctx);
    await colorAlbums(t.ctx);
    expect(stored(t, id)).toEqual(COLORS);
    expect(t.music.coverCalls).toEqual(['https://img.example/1.jpg']);
  });

  it('are read again when the artwork changes, and a week after a cover could not be read', async () => {
    const t = setup();
    await t.person('Frankie');
    const id = await t.album('1001');
    await new Promise((r) => setTimeout(r, 0));
    t.music.coverCalls = [];
    await colorAlbums(t.ctx);
    expect(t.music.coverCalls).toEqual([]);
    t.clock.advanceHours(8 * 24);
    await colorAlbums(t.ctx);
    expect(t.music.coverCalls).toEqual(['https://img.example/1.jpg']);
    t.db.prepare("UPDATE albums SET artwork_url = 'https://img.example/new.jpg' WHERE id = ?").run(id);
    t.music.covers.set('https://img.example/new.jpg', COLORS);
    await colorAlbums(t.ctx);
    expect(stored(t, id)).toEqual(COLORS);
  });

  it('are left alone when reading them fails', async () => {
    const t = setup();
    await t.person('Frankie');
    const id = await t.album('1001');
    t.music.coverColors = async () => {
      throw new Error('down');
    };
    await colorAlbum(t.ctx, id);
    expect(stored(t, id)).toBeNull();
  });
});
