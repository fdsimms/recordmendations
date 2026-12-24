/**
 * Milliseconds `fn` takes. For reading text someone else wrote, where a pattern that rereads the rest of
 * it from every place it could start takes seconds on a long one, and one pass takes a few milliseconds.
 */
export function took(fn: () => unknown): number {
  const start = performance.now();
  fn();
  return performance.now() - start;
}

/** Well over what one pass takes on a slow machine, and well under what rereading takes on a fast one. */
export const ONE_PASS_MS = 400;
