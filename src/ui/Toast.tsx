import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FullWindowOverlay } from 'react-native-screens';
import { AlbumArt } from './AlbumArt';
import { Icon } from './Icon';
import { T } from './kit';
import { font, radius, space, useColors } from './theme';

/**
 * A short message that floats over the page for a few seconds: a pick sent, or something that
 * couldn't be saved when there's no field to show it beside. It's the app's own, on the phone and the
 * web, instead of a system alert that stops everything for a line of news. One at a time: a new one
 * replaces whatever is showing. A tap puts it away early.
 */
export type ToastContent = {
  title: string;
  message?: string;
  /** `error` for something that went wrong; it stays up longer and is drawn in the warning color. */
  tone?: 'done' | 'error';
  /** The album it's about. Its cover leads the toast, so it reads as that album's news. */
  artworkUrl?: string | null;
  /** A video's thumbnail is 16:9. */
  wide?: boolean;
};

type Shown = ToastContent & { id: number };

let show: ((t: Shown) => void) | null = null;
let nextId = 1;

export function showToast(t: ToastContent) {
  show?.({ ...t, id: nextId++ });
}

const HOLD = { done: 4000, error: 7000 };
const ART = 44;

/** Mounted once, in the root layout. On the iPhone toasts sit under the status bar, away from the tab bar; on the web, along the bottom. */
export function ToastHost() {
  const [toast, setToast] = useState<Shown | null>(null);
  const shown = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(false);
  const insets = useSafeAreaInsets();
  const top = Platform.OS !== 'web';

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setStill);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    show = setToast;
    return () => {
      sub.remove();
      if (show === setToast) show = null;
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const tone = toast.tone ?? 'done';
    if (Platform.OS === 'ios') {
      void Haptics.notificationAsync(tone === 'error' ? Haptics.NotificationFeedbackType.Error : Haptics.NotificationFeedbackType.Success);
      AccessibilityInfo.announceForAccessibility(toast.message ? `${toast.title}. ${toast.message}` : toast.title);
    }
    shown.setValue(0);
    Animated.timing(shown, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
    const timer = setTimeout(() => hide(toast.id), HOLD[tone]);
    return () => clearTimeout(timer);
  }, [toast]);

  const hide = (id: number) => {
    Animated.timing(shown, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start(({ finished }) => {
      if (finished) setToast((t) => (t?.id === id ? null : t));
    });
  };

  if (!toast) return null;
  const slide = still ? 0 : top ? -24 : 24;
  const body = (
    <View
      pointerEvents="box-none"
      style={[StyleSheet.absoluteFill, { justifyContent: top ? 'flex-start' : 'flex-end', alignItems: 'center', paddingHorizontal: space.lg }, top ? { paddingTop: insets.top + space.sm } : { paddingBottom: insets.bottom + space.xl }]}
    >
      <Animated.View
        style={{ width: '100%', maxWidth: 440, opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [slide, 0] }) }] }}
      >
        <Card toast={toast} onPress={() => hide(toast.id)} />
      </Animated.View>
    </View>
  );
  // Above everything on the iPhone, a modal sheet included (a toast shown as a sheet closes would
  // otherwise slide in under it).
  return Platform.OS === 'ios' ? <FullWindowOverlay>{body}</FullWindowOverlay> : body;
}

function Card({ toast, onPress }: { toast: Shown; onPress: () => void }) {
  const c = useColors();
  const error = toast.tone === 'error';
  const lead =
    toast.artworkUrl !== undefined ? (
      <AlbumArt uri={toast.artworkUrl} size={toast.wide ? ART * 1.5 : ART} wide={toast.wide} radius={6} />
    ) : (
      <View style={{ width: 32, height: 32, borderRadius: radius.pill, backgroundColor: error ? c.danger : c.mint, alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={error ? 'close' : 'check'} size={18} color={error ? c.onAccent : c.highlightInk} strokeWidth={2.5} />
      </View>
    );
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={error ? 'alert' : undefined}
      accessibilityLiveRegion={error ? 'assertive' : 'polite'}
      accessibilityHint="Tap to dismiss"
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.md,
        paddingRight: space.lg,
        borderRadius: radius.lg,
        // Inverted (light card on dark, dark on light) so it never reads as one of the page's own
        // cards: the shadow alone vanishes against a dark page.
        backgroundColor: c.primary,
        boxShadow: c.float,
        opacity: pressed ? 0.9 : 1,
      })}
    >
      {lead}
      <View style={{ flex: 1, gap: 2 }}>
        <T style={{ fontFamily: font.semi }} color={c.onPrimary}>
          {toast.title}
        </T>
        {toast.message ? (
          <T v="small" color={c.onPrimary} style={{ opacity: 0.75 }}>
            {toast.message}
          </T>
        ) : null}
      </View>
    </Pressable>
  );
}
