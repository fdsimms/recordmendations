/**
 * Reading an album cover's main colors, for the pages that are drawn in them (shared/albumColors.ts
 * turns these into a page's colors). A small copy of the cover is fetched once and its pixels are
 * grouped into the few colors a person would name.
 *
 * Only JPEGs are read, which is what Apple, Spotify and YouTube all serve, so this needs one small
 * decoder written in JavaScript rather than a native image library handling files from anywhere.
 * An album whose cover can't be read keeps the app's own colors.
 */
import { decode } from 'jpeg-js';
import type { CoverColors } from '../../shared/albumColors.ts';
import { distance, type Lab, labToHex, rgbToLab } from '../../shared/color.ts';
import { artworkAt } from '../../shared/links.ts';
import { type FetchDeps, safeGetBytes } from './safeFetch.ts';

const MAX_BYTES = 3_000_000;
/** About this many pixels a side are looked at; more changes nothing. */
const SAMPLE = 64;
/** Colors closer than this are one color. */
const SAME = 0.1;
const MAX_SWATCHES = 8;
const MIN_SHARE = 0.008;
/** The strips along the bottom and top, as a share of the height. */
const EDGE = 0.12;

/** The main colors of an image's pixels (RGBA, row by row). */
export function colorsOf({ width, height, data }: { width: number; height: number; data: Uint8Array }): CoverColors {
  const step = Math.max(1, Math.floor(Math.max(width, height) / SAMPLE));
  // First into a coarse grid of similar colors, then the fullest cells gather up their neighbors.
  const cells = new Map<string, { sum: Lab; n: number; edge: number }>();
  const top: Lab = [0, 0, 0];
  let total = 0;
  let edgeTotal = 0;
  let topTotal = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const lab = rgbToLab([data[i], data[i + 1], data[i + 2]]);
      const key = lab.map((v) => Math.round(v / 0.04)).join();
      const cell = cells.get(key) ?? { sum: [0, 0, 0] as Lab, n: 0, edge: 0 };
      cells.set(key, cell);
      const bottom = y >= height * (1 - EDGE);
      for (let k = 0; k < 3; k++) {
        cell.sum[k] += lab[k];
        if (y < height * EDGE) top[k] += lab[k];
      }
      cell.n++;
      total++;
      if (bottom) {
        cell.edge++;
        edgeTotal++;
      }
      if (y < height * EDGE) topTotal++;
    }
  }
  const mean = (sum: Lab, n: number): Lab => [sum[0] / n, sum[1] / n, sum[2] / n];
  const left = [...cells.values()].sort((a, b) => b.n - a.n);
  const groups: { sum: Lab; n: number; edge: number; at: Lab }[] = [];
  for (const cell of left) {
    const at = mean(cell.sum, cell.n);
    const near = groups.map((g) => ({ g, d: distance(g.at, at) })).sort((a, b) => a.d - b.d)[0];
    if (near && near.d < SAME) {
      for (let k = 0; k < 3; k++) near.g.sum[k] += cell.sum[k];
      near.g.n += cell.n;
      near.g.edge += cell.edge;
    } else {
      groups.push({ sum: [...cell.sum], n: cell.n, edge: cell.edge, at });
    }
  }
  const round = (v: number) => Math.round(v * 1000) / 1000;
  const swatches = groups
    .sort((a, b) => b.n - a.n)
    .filter((g, i) => i === 0 || g.n / total >= MIN_SHARE)
    .slice(0, MAX_SWATCHES)
    .map((g) => ({ hex: labToHex(mean(g.sum, g.n)), share: round(g.n / total), edge: round(g.edge / Math.max(1, edgeTotal)) }));
  return { swatches, top: labToHex(mean(top, Math.max(1, topTotal))) };
}

/** A cover's colors, or null when it can't be fetched or isn't a JPEG. */
export async function readCoverColors(artworkUrl: string, deps: FetchDeps): Promise<CoverColors | null> {
  const got = await safeGetBytes(artworkAt(artworkUrl, 100) ?? artworkUrl, deps, { max: MAX_BYTES, accept: 'image/jpeg' });
  // Every JPEG starts with these two bytes, whatever the server calls it.
  if (!got || got.body[0] !== 0xff || got.body[1] !== 0xd8) return null;
  try {
    return colorsOf(decode(got.body, { useTArray: true, maxResolutionInMP: 4, maxMemoryUsageInMB: 64 }));
  } catch {
    return null;
  }
}
