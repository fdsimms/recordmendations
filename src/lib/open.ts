import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

/** Opens a streaming link: on the phone the service's own app takes it; on the web, a new tab. */
export async function openLink(url: string) {
  if (Platform.OS === 'web') {
    window.open(url, '_blank', 'noopener');
    return;
  }
  await Linking.openURL(url);
}
