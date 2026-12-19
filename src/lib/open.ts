import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

/**
 * Opens a streaming link: on the phone the service's own app takes it; on the web, a new tab.
 * `appUrl` is the app's own address, tried first on the phone, with `url` as the fallback when the app isn't installed.
 */
export async function openLink(url: string, appUrl?: string) {
  if (Platform.OS === 'web') {
    window.open(url, '_blank', 'noopener');
    return;
  }
  if (appUrl) {
    try {
      await Linking.openURL(appUrl);
      return;
    } catch {
      // Not installed: the web link below.
    }
  }
  await Linking.openURL(url);
}
