import { describe, expect, it } from 'vitest';
import { type AlbumPalette, albumPalette, type CoverColors, isDark, MACHINE_BLACK } from '../../shared/albumColors.ts';
import { contrast, distance, hexToLab, hexToLch, lchToHex } from '../../shared/color.ts';

const cover = (top: string, swatches: [hex: string, share: number, edge: number][]): CoverColors => ({ top, swatches: swatches.map(([hex, share, edge]) => ({ hex, share, edge })) });

/** What server/src/coverColors.ts read from these covers. */
const COVERS: Record<string, CoverColors> = {
  'Titanic Rising': cover('#75697E', [['#1C3055', 0.164, 0], ['#71655D', 0.143, 0.133], ['#180E0D', 0.135, 0.649], ['#D1BBA6', 0.122, 0], ['#33568D', 0.106, 0], ['#4C4543', 0.099, 0.091], ['#9F8B7A', 0.082, 0.026], ['#36241C', 0.055, 0.101]]),
  'Songs in the Key of Life': cover('#AC4735', [['#E5553E', 0.373, 0.299], ['#A53532', 0.18, 0.184], ['#F5A24D', 0.136, 0.299], ['#772D27', 0.106, 0.082], ['#FCF7E5', 0.077, 0], ['#FACF7E', 0.07, 0.124], ['#3F1B18', 0.02, 0], ['#A16838', 0.018, 0.008]]),
  'Rumours': cover('#F4F1DF', [['#FEFCEA', 0.683, 0.833], ['#101215', 0.103, 0.011], ['#D4D5D2', 0.083, 0.043], ['#4A4B4E', 0.038, 0.039], ['#A8A8A5', 0.033, 0.013], ['#2B2C30', 0.027, 0.033], ['#878887', 0.017, 0.011], ['#6D6F70', 0.016, 0.016]]),
  'Remain in Light': cover('#7F7F81', [['#B33337', 0.41, 0.108], ['#1D1C1D', 0.179, 0.542], ['#605053', 0.101, 0.113], ['#6C90AB', 0.097, 0.05], ['#3B3132', 0.064, 0.093], ['#74727B', 0.047, 0.038], ['#FAF9FB', 0.045, 0], ['#682124', 0.027, 0.037]]),
  'Back in Black': cover('#101215', [['#0F1114', 0.947, 1], ['#303235', 0.05, 0]]),
  'a bright yellow single': cover('#C5C32F', [['#FDFA10', 0.648, 0.842], ['#F964CB', 0.06, 0.003], ['#241F1A', 0.056, 0], ['#F9F8F5', 0.048, 0.073], ['#050103', 0.038, 0], ['#D0C4C8', 0.025, 0.076], ['#BCB843', 0.024, 0.003], ['#413C2D', 0.015, 0]]),
  'The Beatles': cover('#FFFFFF', [['#FFFFFF', 0.994, 1]]),
  'Chutes Too Narrow': cover('#AEC9CE', [['#91C378', 0.345, 0.533], ['#8E8B8F', 0.157, 0.01], ['#A9DAE4', 0.144, 0.103], ['#E1D7AE', 0.09, 0.232], ['#F4F9F6', 0.077, 0], ['#EBB350', 0.059, 0.002], ['#5EA7C7', 0.028, 0.039], ['#ADAFAB', 0.023, 0.01]]),
};

/** Covers nobody made: every combination of plain colors, then noise from a fixed seed. */
function madeUp(): [string, CoverColors][] {
  const plain = ['#000000', '#FFFFFF', '#808080', '#FF0000', '#00FF00', '#0000FF', '#FFFF00', '#FF00FF', '#00FFFF', '#7A5230'];
  const out: [string, CoverColors][] = plain.flatMap((a) => plain.map((b): [string, CoverColors] => [`${a} and ${b}`, cover(a, a === b ? [[a, 1, 1]] : [[a, 0.6, 0.6], [b, 0.4, 0.4]])]));
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 150; i++) {
    const swatches = Array.from({ length: 1 + Math.floor(random() * 7) }, (): [string, number, number] => [lchToHex({ l: random(), c: random() * 0.3, h: random() * 360 }), random(), random()]);
    out.push([`noise ${i}`, cover('#808080', swatches)]);
  }
  return out;
}

const SCHEMES = ['light', 'dark'] as const;
const palettes = (of: [string, CoverColors][]) => of.flatMap(([name, c]) => SCHEMES.map((s): [string, AlbumPalette] => [`${name}, ${s}`, albumPalette(c, s)]));

/** Everything written on something else: the text, what it's on, and the least contrast. */
function pairs(p: AlbumPalette): [string, string, string, number][] {
  const over = { bg: p.bg, surface: p.surface, fill: p.fill };
  const on = (name: keyof AlbumPalette, min: number) => Object.entries(over).map(([k, v]): [string, string, string, number] => [`${name} on ${k}`, p[name], v, min]);
  return [
    ...on('ink', 6),
    ...on('inkSoft', 4.5),
    ...on('placeholder', 4.5),
    ...on('accent', 4.5),
    ...on('danger', 4.5),
    ...on('inkFaint', 3),
    ...on('star', 3),
    ...on('starOther', 3),
    ['the title on its mark', p.onTitleMark, p.titleMark, 4.5],
    ['the artist on its mark', p.onArtistMark, p.artistMark, 4.5],
    ['what is printed on a machine', p.onMachine, p.machine, 4.5],
    ["a machine's black parts", MACHINE_BLACK, p.machine, 2],
    ['a button', p.onPrimary, p.primary, 4.5],
    ['text on the accent', p.onAccent, p.accent, 4.5],
    ["the record's label", p.recordLabel, p.record, 3],
    ["play on the record's label", p.onRecordLabel, p.recordLabel, 3],
  ];
}

describe('albumPalette', () => {
  it('keeps everything readable, whatever the cover', () => {
    const failed = palettes([...Object.entries(COVERS), ...madeUp()]).flatMap(([name, p]) =>
      pairs(p)
        .filter(([, a, b, min]) => contrast(a, b) < min)
        .map(([what, a, b]) => `${name}: ${what} (${a} on ${b}, ${contrast(a, b).toFixed(2)})`),
    );
    expect(failed).toEqual([]);
  });

  it("keeps a machine the artist mark's color unless that's nearly black", () => {
    const pale = albumPalette(COVERS.Rumours, 'light');
    expect(pale.machine).toBe(pale.artistMark);
    const black = albumPalette(COVERS['a bright yellow single'], 'light');
    expect(contrast(black.artistMark, MACHINE_BLACK)).toBeLessThan(1.5);
    expect(hexToLch(black.machine).l).toBeLessThan(0.5); // charcoal, not gray
  });

  it('is always a dark page in the dark scheme', () => {
    const light = palettes([...Object.entries(COVERS), ...madeUp()]).filter(([name, p]) => name.endsWith('dark') && !isDark(p.bg));
    expect(light.map(([name]) => name)).toEqual([]);
  });

  it("takes the page from the cover's main color", () => {
    const hue = (name: string, scheme: 'light' | 'dark') => hexToLch(albumPalette(COVERS[name], scheme).bg);
    for (const scheme of SCHEMES) {
      expect(hue('Titanic Rising', scheme).h).toBeGreaterThan(240); // blue
      expect(hue('Titanic Rising', scheme).h).toBeLessThan(280);
      expect(hue('Songs in the Key of Life', scheme).h).toBeLessThan(45); // red
      expect(hue('Songs in the Key of Life', scheme).c).toBeGreaterThan(0.1);
    }
  });

  it('gives a pale cover a pale page with dark marks in the light scheme, and a dark page with light marks in the dark one', () => {
    const light = albumPalette(COVERS.Rumours, 'light');
    expect(isDark(light.bg)).toBe(false);
    expect(isDark(light.titleMark)).toBe(true);
    const dark = albumPalette(COVERS.Rumours, 'dark');
    expect(isDark(dark.bg)).toBe(true);
    expect(isDark(dark.titleMark)).toBe(false);
  });

  it('gives a dark cover a dark page even in the light scheme', () => {
    expect(isDark(albumPalette(COVERS['Back in Black'], 'light').bg)).toBe(true);
  });

  it('draws marks that stand off the page and from each other', () => {
    for (const [name, p] of palettes(Object.entries(COVERS))) {
      expect(distance(hexToLab(p.titleMark), hexToLab(p.bg)), name).toBeGreaterThan(0.15);
      expect(distance(hexToLab(p.titleMark), hexToLab(p.artistMark)), name).toBeGreaterThan(0.1);
    }
  });
});
