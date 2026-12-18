/**
 * The words nobody may post: slurs and telling someone to kill themselves. App Review asks an app
 * where people write to each other for a filter (guideline 1.2), and `text` in actions.ts runs every
 * name, note and comment through this one check. Favorite lines skip it, since they quote a song's
 * lyrics, which can hold words a person may not write themselves. Ordinary swearing is allowed: people
 * write about music, and "this album is fucking great" is a review, not abuse.
 *
 * Matching is by whole word, so "Scunthorpe" or "chink in the armor" never trip it, after folding
 * case, accents and the usual number-for-letter swaps. Words that are mostly innocent ("coon", "dyke",
 * "chink") are left out rather than refusing people who meant nothing by them; reporting and
 * blocking cover what a list can't. Reports themselves are never filtered (moderation.ts), so
 * someone can quote what they're reporting.
 */

// Each as it is spelled after `fold`: lowercase, no accents, digits read as letters.
const WORDS = new Set([
  'nigger', 'niggers', 'nigga', 'niggas', 'niggaz', 'sandnigger', 'sandniggers',
  'faggot', 'faggots', 'fag', 'fags', 'faggy',
  'tranny', 'trannies', 'trannys',
  'retard', 'retards', 'retarded',
  'kike', 'kikes', 'spic', 'spics', 'wetback', 'wetbacks', 'beaner', 'beaners',
  'gook', 'gooks', 'raghead', 'ragheads', 'towelhead', 'towelheads', 'paki', 'pakis',
  'kys',
]);

// Phrases, as words joined by one space after `fold`.
const PHRASES = ['kill yourself', 'kill urself', 'kill your self', 'hang yourself'];

const SWAPS: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i' };

/**
 * Lowercase with accents off, then everything but letters a space. With `swaps`, digits and symbols
 * are read as the letters they stand in for first ("f4g"); without, they split words ("kys!"). Both
 * readings are checked, since either alone misses one of those.
 */
function fold(s: string, swaps: boolean): string {
  let t = s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  if (swaps) t = t.replace(/[013457@$!]/g, (c) => SWAPS[c] ?? c);
  return t.replace(/[^a-z]+/g, ' ').trim();
}

function holds(folded: string): boolean {
  if (!folded) return false;
  if (folded.split(' ').some((w) => WORDS.has(w))) return true;
  const padded = ` ${folded} `;
  return PHRASES.some((p) => padded.includes(` ${p} `));
}

/** The refusal, for `what` as `text` names it ('A comment', 'Your name'). */
export const blockedWordMessage = (what: string) => `${what} has a word Recordmendations doesn't allow. Take it out, then try again.`;

/** Whether `s` holds a word or phrase nobody may post. */
export function hasBlockedWord(s: string): boolean {
  return holds(fold(s, false)) || holds(fold(s, true));
}
