import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * Whether the clipboard holds text right now, so a "Paste" button can look inactive when there's nothing to paste.
 * It only asks iOS whether text is there (`hasStringAsync`, `hasUrlAsync`), never for the text itself, so it
 * doesn't trigger iOS's "Allow Paste" prompt. It rechecks when the app comes back to the foreground, which is
 * when someone has just copied a link in another app, and when the clipboard changes while the app is open.
 */
export function useClipboardHasText(): boolean {
  const [has, setHas] = useState(false);

  useEffect(() => {
    let current = true;
    const check = () => {
      Promise.all([Clipboard.hasStringAsync(), Clipboard.hasUrlAsync().catch(() => false)])
        .then(([text, url]) => current && setHas(text || url))
        .catch(() => current && setHas(false));
    };
    check();
    const appState = AppState.addEventListener('change', (s) => s === 'active' && check());
    const clipboard = Clipboard.addClipboardListener(check);
    return () => {
      current = false;
      appState.remove();
      clipboard.remove();
    };
  }, []);

  return has;
}
