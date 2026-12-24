/** The taps in the hand that go with something torn, set down or caught. Only the iPhone has them. (`tap` in kit.tsx is a button's.) */
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let lastRustle = 0;
/** A tick as something tears, no faster than can be felt. */
export function rustle() {
  if (Platform.OS !== 'ios' || Date.now() - lastRustle < 45) return;
  lastRustle = Date.now();
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

/** Something landing. */
export function thump() {
  if (Platform.OS === 'ios') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
}
