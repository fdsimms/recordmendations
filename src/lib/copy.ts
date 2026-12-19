import * as Clipboard from 'expo-clipboard';
import { messageOf } from './api';
import { notify } from './confirm';
import { showToast } from '../ui/Toast';

/**
 * The one way the app puts text on the clipboard. It confirms with a toast (which also gives the
 * success haptic on the iPhone), so a copy is never silent; copying anywhere else goes through here.
 */
export async function copyText(text: string, title: string, message?: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(text);
  } catch (e) {
    notify("Couldn't copy it", messageOf(e));
    return false;
  }
  showToast({ title, message });
  return true;
}
