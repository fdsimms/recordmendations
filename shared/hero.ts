/**
 * How big the title marked over the bottom edge of an album's cover is. Pure, so the rules are tested.
 */

/** About how wide a character is in the marks' narrow bold cut, as a share of its size. */
function charEm(ch: string): number {
  if (ch === ' ') return 0.2;
  if (/[iljtfrI1.,:;!'’()|-]/.test(ch)) return 0.3;
  if (/[mwMW@&%—]/.test(ch)) return 0.68;
  if (/[A-Z0-9]/.test(ch)) return 0.53;
  // Anything outside the Latin alphabet may be drawn in another font, as wide as it is tall.
  return ch.charCodeAt(0) > 0x24f ? 1 : 0.44;
}
const textEm = (s: string) => [...s].reduce((n, ch) => n + charEm(ch), 0);

/** The smallest a title's marks get. */
export const TITLE_MIN = 26;
/** The sizes a title comes in, and the most lines it may take at each. */
const TITLE_SIZES: [size: number, lines: number][] = [
  [68, 1],
  [56, 1],
  [48, 2],
  [40, 3],
  [32, 3],
  [TITLE_MIN, Infinity],
];

/** The biggest size where a title fits `width` in few enough lines, never breaking a word. */
export function titleMarkSize(title: string, width: number): number {
  const words = title.split(/\s+/).filter(Boolean);
  const fits = ([size, most]: [number, number]) => {
    let lines = 1;
    let line = 0;
    for (const w of words) {
      const em = textEm(w) * size;
      if (em > width) return false;
      if (line && line + charEm(' ') * size + em > width) {
        lines++;
        line = em;
      } else line += (line ? charEm(' ') * size : 0) + em;
    }
    return lines <= most;
  };
  return (TITLE_SIZES.find(fits) ?? TITLE_SIZES.at(-1)!)[0];
}
