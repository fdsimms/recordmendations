import { Image } from 'expo-image';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { artworkAt } from '../../shared/links';
import { Icon } from './Icon';
import { useColors } from './theme';

/** A vinyl record: dark, with a visible edge, a few grooves, and a label in the app's two colors. */
export function Record({ size, label }: { size: number; label?: string }) {
  const c = useColors();
  const r = size / 2;
  // A thin lighter edge: on a dark background the black disc alone disappears.
  const rim = Math.max(1, size / 60);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      <Circle cx={r} cy={r} r={r - rim / 2} fill={c.record} stroke={c.recordRim} strokeWidth={rim} />
      {[0.92, 0.82, 0.72, 0.62, 0.52].map((k) => (
        <Circle key={k} cx={r} cy={r} r={r * k} fill="none" stroke={c.recordGroove} strokeWidth={Math.max(0.6, size / 220)} />
      ))}
      <Circle cx={r} cy={r} r={r * 0.34} fill={label ?? c.pink} />
      <Circle cx={r} cy={r} r={r * 0.2} fill="none" stroke={c.mint} strokeWidth={r * 0.06} />
      <Circle cx={r} cy={r} r={r * 0.04} fill={c.record} />
    </Svg>
  );
}

/**
 * An album's cover. With `record`, the record slides halfway out of the sleeve when it first appears
 * (today's album, a pick being sent). `wide` draws a video's 16:9 thumbnail at `size` wide.
 */
export function AlbumArt({ uri, size, record, radius = 10, wide }: { uri: string | null; size: number; record?: boolean; radius?: number; wide?: boolean }) {
  const height = wide ? Math.round((size * 9) / 16) : size;
  const c = useColors();
  const slide = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!record) return;
    Animated.timing(slide, { toValue: 1, duration: 700, delay: 150, easing: Easing.out(Easing.back(1.2)), useNativeDriver: true }).start();
  }, [record, slide, uri]);
  const peek = size * 0.34;
  const px = Math.round(size * 2);
  const src = artworkAt(uri, px > 600 ? 600 : px) ?? uri;
  // The outer view carries the shadow (an overflow-hidden view clips its own on iOS); the inner one
  // clips the picture and draws the hairline edge that keeps a dark cover visible on a dark page.
  const cover = (
    <View
      style={{
        width: size,
        height,
        borderRadius: radius,
        backgroundColor: c.fill,
        shadowColor: c.artGlow,
        shadowOpacity: record ? c.artGlowOpacity : 0,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 6 },
      }}
    >
      <View
        style={{
          width: size,
          height,
          borderRadius: radius,
          overflow: 'hidden',
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: c.artEdge,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {src ? (
          <Image source={{ uri: src }} style={{ width: size, height }} contentFit="cover" transition={200} accessibilityIgnoresInvertColors />
        ) : (
          <Icon name="note" size={height * 0.35} color={c.inkFaint} />
        )}
      </View>
    </View>
  );
  if (!record) return cover;
  return (
    <View style={{ width: size + peek, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View
        style={{
          position: 'absolute',
          top: size * 0.04,
          left: 0,
          transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, peek] }) }, { rotate: slide.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '120deg'] }) }],
        }}
      >
        <Record size={size * 0.92} />
      </Animated.View>
      {cover}
    </View>
  );
}
