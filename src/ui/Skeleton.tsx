/**
 * A page before its data arrives: the page itself, with gray shapes where the words and pictures will
 * be, so nothing jumps when they come. Cards, lines and words that are always the same are drawn as they
 * are, and only the shapes pulse. What each screen looks like is src/screens/Skeletons.tsx.
 * A wait with no shape of its own (a code being checked) keeps kit's `Loading` spinner.
 */
import React, { createContext, useContext, useEffect, useRef } from 'react';
import { Animated, Easing, Platform, type StyleProp, View, type ViewStyle } from 'react-native';
import { useReduceMotion } from '../lib/useReduceMotion';
import { TYPE, type Variant } from './kit';
import { radius, space, useColors } from './theme';

type Width = number | `${number}%`;

/** How faint the shapes are just now. The same for all of them, so they pulse together. */
const Pulse = createContext<Animated.Value | number>(1);

/** Goes round a page's shapes: they pulse together (still, with Reduce Motion on), and a screen reader hears `label` once in place of everything in it. */
export function Skeleton({ label, gap = space.lg, style, children }: { label: string; gap?: number; style?: StyleProp<ViewStyle>; children: React.ReactNode }) {
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce !== false) return;
    const to = (toValue: number) => Animated.timing(pulse, { toValue, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== 'web' });
    const loop = Animated.loop(Animated.sequence([to(0.5), to(1)]));
    loop.start();
    return () => {
      loop.stop();
      pulse.setValue(1);
    };
  }, [reduce, pulse]);
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} pointerEvents="none">
      <View aria-hidden style={[{ gap }, style]}>
        <Pulse.Provider value={pulse}>{children}</Pulse.Provider>
      </View>
    </View>
  );
}

/** One gray block: a cover, a button, a field. */
export function Bone({ width = '100%', height, round = radius.sm, style }: { width?: Width; height: number; round?: number; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return <Animated.View style={[{ width, height, borderRadius: round, backgroundColor: c.border, opacity: useContext(Pulse) }, style]} />;
}

/** A gray bar where a line of text will be. It takes the line's whole height, so nothing moves when the words arrive, and draws only the letters' part of it. */
export function TextBone({ v = 'body', width, style }: { v?: Variant; width: Width; style?: StyleProp<ViewStyle> }) {
  const line = TYPE[v].lineHeight ?? space.xl;
  const letters = Math.round(line * 0.6);
  return (
    <View style={[{ height: line, width, justifyContent: 'center' }, style]}>
      <Bone height={letters} round={Math.min(radius.sm, letters / 2)} />
    </View>
  );
}
