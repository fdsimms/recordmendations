import { Alert, Platform } from 'react-native';
import { askOnWeb } from '../ui/ConfirmDialog';
import { showToast } from '../ui/Toast';

/** Asks before something that can't be undone: the system alert on the iPhone, the app's own dialog on the web (React Native's Alert does nothing there). */
export function confirm(title: string, message: string, action: string): Promise<boolean> {
  if (Platform.OS === 'web') return askOnWeb(title, message, action);
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

/** Tells the person something went wrong when there's no field to show it beside, in a toast (`showToast`). */
export function notify(title: string, message: string) {
  showToast({ title, message, tone: 'error' });
}
