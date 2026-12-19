import { Platform, Share } from 'react-native';
import { copyText } from './copy';

/** The share sheet on the phone; on the web, the browser's share where it has one, or a copy. Returns what happened. */
export async function shareLink(url: string, message: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (Platform.OS !== 'web') {
    const r = await Share.share({ message: `${message} ${url}` });
    return r.action === Share.dismissedAction ? 'cancelled' : 'shared';
  }
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ text: message, url });
      return 'shared';
    } catch {
      return 'cancelled';
    }
  }
  return (await copyText(url, 'Link copied', 'Paste it into a text or email.')) ? 'copied' : 'cancelled';
}
