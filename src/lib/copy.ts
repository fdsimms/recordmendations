import * as Clipboard from 'expo-clipboard';
import { messageOf } from './api';
import { notify } from './confirm';

/** The one way the app puts text on the clipboard. Returns whether it worked; a failure is already shown, in a toast. The caller shows the success (see `CopyButton`). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await Clipboard.setStringAsync(text);
    return true;
  } catch (e) {
    notify("Couldn't copy it", messageOf(e));
    return false;
  }
}
