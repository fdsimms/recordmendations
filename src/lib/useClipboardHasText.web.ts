/**
 * Browsers ask for permission to look at the clipboard at all, even to see whether it holds text, so the web
 * can't tell in advance. It says no, so Send doesn't offer a Paste button there: pasting into the search
 * field, which its placeholder already invites, works in every browser without asking.
 */
export function useClipboardHasText(): boolean {
  return false;
}
