/** What a field that saves a draft as you type shows. No dependencies. */

/**
 * The note in the field, and whether it's still to be saved: what has been typed since the page opened, or
 * what's saved while nothing has (`typed` null). The saved one can arrive after the page does, since a page
 * opens with what it had last time, so a copy of it taken on opening would bring back an older note.
 */
export function draftNote(typed: string | null, saved: string): { note: string; typedSince: boolean } {
  const note = typed ?? saved;
  return { note, typedSince: note.trim() !== saved };
}
