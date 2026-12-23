import { Platform } from 'react-native';

/**
 * Says whether one choice in a list (`accessibilityRole="radio"`) is the one picked. React Native Web
 * ignores `accessibilityState`, so on the web it's `aria-checked`, which is what a radio there takes.
 * A checkbox or switch uses `aria-checked` itself: it means the same on both.
 */
export function picked(on: boolean) {
  return Platform.OS === 'web' ? { 'aria-checked': on } : { accessibilityState: { selected: on } };
}
