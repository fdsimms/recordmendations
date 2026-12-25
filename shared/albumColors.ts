/**
 * The colors a page takes from its album's cover (the album's own page, and its card on Today). The server reads
 * the cover once (server/src/coverColors.ts) and stores what it found as `CoverColors`: the cover's
 * main colors and how much of it each covers. This turns those into every color the page needs, for
 * light and for dark, so the rules can change without reading any cover again.
 *
 * Whatever the cover, text stays readable: every pair is moved apart until it passes, and
 * tests/shared/albumColors.test.ts checks them all over many covers.
 */
import { contrast, distance, hexToLab, hexToLch, type Lch, lchToHex, mix } from './color.ts';

export interface CoverSwatch {
  hex: string;
  /** How much of the cover it is, 0 to 1. */
  share: number;
  /** How much of the strip along the cover's bottom it is, which is where the page meets it. */
  edge: number;
}

export interface CoverColors {
  /** The cover's main colors, the biggest first. */
  swatches: CoverSwatch[];
  /** The average along the top, under the phone's status bar. */
  top: string;
}

/** The tokens of src/ui/theme.ts that an album's page replaces. */
export interface AlbumPalette {
  bg: string;
  surface: string;
  fill: string;
  ink: string;
  inkSoft: string;
  inkFaint: string;
  placeholder: string;
  border: string;
  accent: string;
  onAccent: string;
  primary: string;
  onPrimary: string;
  danger: string;
  titleMark: string;
  onTitleMark: string;
  artistMark: string;
  onArtistMark: string;
  machine: string;
  onMachine: string;
  star: string;
  starOther: string;
  record: string;
  recordGroove: string;
  recordRim: string;
  recordLabel: string;
  recordRing: string;
  onRecordLabel: string;
}

/** Text's least contrast, a step over the 4.5 the guidelines ask for so rounding can't undo it. */
const TEXT = 4.6;
/** The page's own ink, which carries everything read at length. White can't do much better on the lightest dark pages. */
const INK = 6;
/** Icons, stars and outlines. */
const GRAPHIC = 3.1;

/** The black parts of the record player, the tape deck and the TV (src/ui/theme.ts); none is lighter. */
export const MACHINE_BLACK = '#2A2433';
/** How far a machine's body stands off them. Any nearer and a tape counter's windows and a TV's speaker vanish into it. */
const BODY = 2;

/** Moves a color lighter or darker, a little at a time, until it stands `min` apart from all of `against`. */
function apart(color: string, against: string[], min: number, lighter: boolean): string {
  const lch = hexToLch(color);
  let hex = color;
  for (let l = lch.l; !against.every((a) => contrast(hex, a) >= min); ) {
    l += lighter ? 0.01 : -0.01;
    if (l <= 0 || l >= 1) return lighter ? '#FFFFFF' : '#000000';
    hex = lchToHex({ ...lch, l });
  }
  return hex;
}

/** The hues that turn to mud when darkened (yellow, and the greens and oranges beside it). */
const muddy = (h: number) => h > 75 && h < 125;

/**
 * The cover's color for the page: big, colorful, preferably where the cover meets it, and one that
 * stays itself as a page (an orange dark enough for light text is brown). Judged in the light scheme
 * whichever is on, so an album is the same color in both.
 */
function pageSource(swatches: CoverSwatch[]): Lch {
  const score = (s: CoverSwatch) => {
    const from = hexToLch(s.hex);
    // A color only counts as colorful where it can be seen: near black and near white it can't.
    const vivid = Math.min(1, from.c / 0.12) * (from.l < 0.2 ? from.l / 0.2 : 1);
    const drift = distance(hexToLab(pageColor(from, 'light').bg), hexToLab(s.hex));
    return (s.share + s.edge * 0.12) * (1 + vivid * 2) * Math.max(0.2, 1 - drift * 2);
  };
  return hexToLch([...swatches].sort((a, b) => score(b) - score(a))[0].hex);
}

function pageColor(from: Lch, scheme: 'light' | 'dark'): { bg: string; dark: boolean } {
  const { l, c, h } = from;
  const goLight = scheme === 'light' && (l > 0.72 || (l > 0.55 && (muddy(h) || c < 0.04)));
  if (goLight) {
    // A nearly gray cover makes paper; a colorful one keeps its color, only light enough for dark ink.
    const paper = c < 0.05;
    return { bg: apart(lchToHex({ l: paper ? Math.max(l, 0.94) : Math.max(l, 0.8), c: Math.min(c, paper ? 0.035 : 0.16), h }), [DARK_INK], paper ? 13 : 9.5, true), dark: false };
  }
  // A light cover in the dark scheme leaves only a hint of itself; a dark one keeps its color.
  const pale = l > 0.72;
  const top = scheme === 'dark' ? 0.34 : 0.44;
  const start = { l: pale ? 0.22 : Math.min(top, Math.max(0.21, l)), c: Math.min(c, muddy(h) ? 0.02 : pale ? 0.045 : 0.17), h };
  return { bg: apart(lchToHex(start), [LIGHT_INK], scheme === 'dark' ? 9.5 : 7.2, false), dark: true };
}

const LIGHT_INK = '#FAF4E8';
const DARK_INK = '#16131C';

interface Mark {
  mark: string;
  ink: string;
}

/** A photo's skin or lamplight is a beige once it's flat, so a color with some hue to it gets more. A gray stays gray, and a strong color is strong already. */
const inked = (c: number) => (c < 0.02 || c > 0.12 ? c : c * (1 + 0.6 * Math.min(1, (c - 0.02) / 0.02) * Math.min(1, (0.12 - c) / 0.04)));

/**
 * A highlighter mark in one of the cover's colors, with ink that reads on it. A color bright enough
 * is used as it is, with dark ink, like the app's own mint and pink. A dark one is lifted on a dark
 * page, and on a light page stays dark under light ink.
 */
function markOf(cover: Lch, pageDark: boolean): Mark {
  const from = { ...cover, c: inked(cover.c) };
  const vivid = cover.c > 0.1;
  const h = from.h;
  if (pageDark || (vivid && from.l > 0.62)) {
    const mark = lchToHex({ l: Math.max(from.l, vivid ? 0.68 : 0.84), c: Math.min(from.c, 0.2), h });
    return { mark, ink: apart(lchToHex({ l: 0.22, c: Math.min(from.c, 0.05), h }), [mark], TEXT, false) };
  }
  const mark = lchToHex({ l: from.c < 0.05 ? 0.2 : Math.min(from.l, 0.5), c: Math.min(from.c, 0.19), h });
  return { mark, ink: apart(lchToHex({ l: 0.96, c: Math.min(from.c, 0.03), h }), [mark], TEXT, true) };
}

/** The marks this cover offers, best first: ones that stand off the page, keep the cover's own color, and bring one the page doesn't have. */
function marksFor(swatches: CoverSwatch[], bg: string, dark: boolean): Mark[] {
  const page = hexToLch(bg);
  return swatches
    .map((s) => {
      const from = hexToLch(s.hex);
      const m = markOf(from, dark);
      const hueGap = Math.abs(((from.h - page.h + 540) % 360) - 180) / 180;
      const fresh = from.c > 0.04 && page.c > 0.02 ? hueGap : 0.25;
      const drift = distance(hexToLab(m.mark), hexToLab(s.hex));
      // The page's own color again (red on red) is only for a cover with nothing else in it.
      const again = page.c > 0.06 && from.c > 0.1 && hueGap < 0.09 ? 0.45 : 1;
      return { ...m, off: distance(hexToLab(m.mark), hexToLab(bg)), score: Math.sqrt(s.share) * (0.4 + Math.min(1, from.c / 0.12) + fresh * 1.6) * Math.max(0.15, 1 - drift * 2.4) * again };
    })
    .filter((m) => m.off > (dark ? 0.3 : 0.17))
    .sort((a, b) => b.score - a.score);
}

export function albumPalette(cover: CoverColors, scheme: 'light' | 'dark'): AlbumPalette {
  const source = pageSource(cover.swatches);
  const { bg, dark } = pageColor(source, scheme);
  const lift = (by: number) => {
    const lch = hexToLch(bg);
    return lchToHex({ ...lch, l: dark ? lch.l + by : lch.l - by });
  };
  const fill = lift(0.055);
  const surface = dark ? lift(0.035) : lchToHex({ ...hexToLch(bg), l: Math.min(0.99, hexToLch(bg).l + 0.05), c: hexToLch(bg).c * 0.5 });
  const over = [bg, fill, surface];
  const tint = { c: Math.min(source.c, dark ? 0.025 : 0.04), h: source.h };
  const ink = apart(lchToHex({ l: dark ? 0.96 : 0.2, ...tint }), over, INK, dark);
  const inkSoft = apart(mix(ink, bg, 0.3), over, TEXT, dark);
  const inkFaint = apart(mix(ink, bg, 0.5), over, GRAPHIC, dark);

  const marks = marksFor(cover.swatches, bg, dark);
  const title: Mark = marks[0] ?? { mark: ink, ink: bg };
  const second = marks.find((m) => distance(hexToLab(m.mark), hexToLab(title.mark)) > 0.12);
  // No second color in the cover: the title's, faded toward the page.
  const faded = mix(title.mark, bg, dark ? 0.4 : 0.82);
  const artist = second ?? { mark: faded, ink: apart(dark ? title.ink : ink, [faded], TEXT, contrast('#FFFFFF', faded) > contrast('#000000', faded)) };

  // A machine is the artist mark's color, except that a nearly black one is lifted to a charcoal its black parts show on.
  const machine = apart(artist.mark, [MACHINE_BLACK], BODY, true);

  const record = lchToHex({ l: dark ? 0.16 : 0.2, c: Math.min(source.c, 0.03), h: source.h });
  // The record is dark on every page, so its label is whichever mark shows on it.
  const [label, ring] = contrast(title.mark, record) >= GRAPHIC ? [title, artist] : [artist, title];

  const accent = apart(title.mark, over, TEXT, dark);
  const star = apart(title.mark, over, GRAPHIC, dark);
  const other = apart(artist.mark, over, GRAPHIC, dark);
  return {
    bg,
    surface,
    fill,
    ink,
    inkSoft,
    inkFaint,
    placeholder: inkSoft,
    border: mix(bg, ink, 0.2),
    accent,
    onAccent: apart(dark ? title.ink : bg, [accent], TEXT, contrast('#FFFFFF', accent) > contrast('#000000', accent)),
    // A button on a light page is solid ink, as in the app's own light theme: a pale mark reads as one that's off.
    primary: dark ? title.mark : ink,
    onPrimary: dark ? title.ink : bg,
    danger: apart(dark ? '#FF9A88' : '#B3261E', over, TEXT, dark),
    titleMark: title.mark,
    onTitleMark: title.ink,
    artistMark: artist.mark,
    onArtistMark: artist.ink,
    machine,
    onMachine: apart(artist.ink, [machine], TEXT, isDark(machine)),
    star,
    starOther: distance(hexToLab(other), hexToLab(star)) > 0.1 ? other : inkSoft,
    record,
    recordGroove: lchToHex({ l: 0.36, c: Math.min(source.c, 0.05), h: source.h }),
    recordRim: dark ? mix(bg, ink, 0.25) : lchToHex({ l: 0.2, c: 0.02, h: source.h }),
    recordLabel: apart(label.mark, [record], GRAPHIC, true),
    recordRing: ring.mark,
    onRecordLabel: apart(record, [apart(label.mark, [record], GRAPHIC, true)], GRAPHIC, false),
  };
}

/** Whether the phone's status bar sits on something dark, so its text should be light. */
export const isDark = (hex: string) => contrast(hex, '#FFFFFF') > contrast(hex, '#000000');
