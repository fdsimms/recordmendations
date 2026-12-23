/** The shape of a highlighter mark: a chisel tip leaves edges that aren't quite square. Percent of the mark's width and height, clockwise from the top left. */
export const CHISELS = [
  [[0.6, 7], [99.2, 0], [100, 92], [0, 100]],
  [[0, 0], [100, 6], [98.8, 100], [0.8, 94]],
  [[1, 0], [100, 4], [99.4, 97], [0, 100]],
] as const;

/** Room to either side of the words, wider at the sizes that sit on a cover. */
export const markPad = (size: number) => (size >= 26 ? 10 : 6);
/** The marks of a title that wraps touch, like strokes down a page. */
export const markLine = (size: number, kind: 'title' | 'artist') => Math.round(size * (kind === 'title' ? 1.14 : 1.2));
