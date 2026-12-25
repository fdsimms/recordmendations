/**
 * The top of an album's page, over its cover: round buttons to go back and for what else can be done,
 * in the color of the title's highlighter with a ring in that highlighter's ink. Once the cover has scrolled away the bar fills in and
 * names the album. The page draws it itself, since a system header would keep the cover from
 * reaching the top of the window.
 */
import { router } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, type IconName } from './Icon';
import { tap } from './kit';
import { ScrolledTitle } from './ScrolledTitle';
import { space, useColors, useIsWide, WIDE } from './theme';

const BUTTON = 44;
const PAD = space.xs;

/** How much of the page's top the bar covers once it has filled in. */
export function usePageBarHeight(): number {
  return useSafeAreaInsets().top + BUTTON + PAD * 2;
}

export function PageBar({ title, subtitle, shown, right }: { title?: string; subtitle?: string; /** The page has scrolled past its own title. */ shown: boolean; right?: React.ReactNode }) {
  const c = useColors();
  const { top } = useSafeAreaInsets();
  // In line with the page's columns on a desktop window; a little outside them on a phone, where the buttons float over the cover.
  const side = useIsWide() ? space.xl - 4 : space.lg - 2;
  const fill = useRef(new Animated.Value(shown ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(fill, { toValue: shown ? 1 : 0, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start();
  }, [shown, fill]);
  // Opened from an email, a notification or a shared link there's nothing to go back to, so the button goes to Today.
  const back = router.canGoBack();
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 0, right: 0, paddingTop: top + PAD, paddingBottom: PAD }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: fill, backgroundColor: c.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }]} />
      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.sm, width: '100%', maxWidth: WIDE, alignSelf: 'center', paddingHorizontal: side }}>
        {/* The same mark as the stack's own back button on other pages: an arrow on the web, a chevron on iOS. */}
        <BarButton icon={Platform.OS === 'web' ? 'arrowLeft' : 'chevronLeft'} label={back ? 'Back' : 'Go to Today'} onPress={() => (back ? router.back() : router.replace('/'))} />
        <View pointerEvents="none" style={{ flex: 1, alignItems: 'center' }}>
          {title ? <ScrolledTitle title={title} subtitle={subtitle} shown={shown} /> : null}
        </View>
        {right ?? <View style={{ width: BUTTON }} />}
      </View>
    </View>
  );
}

/**
 * The highlighter is one of the cover's colors, so on its own it can vanish into the cover behind it.
 * Its ink is always far from it, so the fill or the ring stands out whatever is underneath.
 */
export function BarButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: c.titleMark, borderWidth: 2, borderColor: c.onTitleMark, opacity: pressed ? 0.8 : 1 })}
    >
      <Icon name={icon} size={22} color={c.onTitleMark} strokeWidth={2.2} />
    </Pressable>
  );
}
