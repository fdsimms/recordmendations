/** Room to tap around small things, without moving what's drawn. */
import React from 'react';
import { type Insets, Platform, Pressable, type PressableProps, View } from 'react-native';

/** The smallest a tappable area should be, both ways. */
const TAP = 44;

/** The `hitSlop` that brings something `width` by `height` up to `TAP`. */
export function reach(width: number, height = width): Insets {
  const x = Math.max(0, (TAP - width) / 2);
  const y = Math.max(0, (TAP - height) / 2);
  return { top: y, bottom: y, left: x, right: x };
}

/**
 * A Pressable whose `hitSlop` also works on the web, where React Native Web ignores it: an empty
 * view, bigger than the button and inside it, takes the clicks that land just outside.
 */
export function Touch({ hitSlop, children, ref, ...props }: Omit<PressableProps, 'hitSlop' | 'children'> & { hitSlop?: Insets; children?: React.ReactNode; ref?: React.Ref<React.ComponentRef<typeof Pressable>> }) {
  if (Platform.OS !== 'web' || !hitSlop) {
    return (
      <Pressable ref={ref} hitSlop={hitSlop} {...props}>
        {children}
      </Pressable>
    );
  }
  const { top = 0, bottom = 0, left = 0, right = 0 } = hitSlop;
  return (
    <Pressable ref={ref} {...props}>
      {children}
      <View style={{ position: 'absolute', top: -top, bottom: -bottom, left: -left, right: -right }} />
    </Pressable>
  );
}
