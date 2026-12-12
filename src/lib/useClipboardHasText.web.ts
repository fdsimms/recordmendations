/**
 * Browsers ask for permission to look at the clipboard at all, even to see whether it holds text, so the web
 * can't tell in advance. The button stays enabled there.
 */
export function useClipboardHasText(): boolean {
  return true;
}
