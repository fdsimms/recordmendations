import { Image } from 'expo-image';
import React, { useEffect, useId, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, FeColorMatrix, FeGaussianBlur, Filter, Image as SvgImage, Path } from 'react-native-svg';
import { artworkAt } from '../../shared/links';
import { useReduceMotion } from '../lib/useReduceMotion';
import { Icon } from './Icon';
import { useColors } from './theme';

const GROOVES = [0.92, 0.84, 0.76, 0.68, 0.6, 0.52, 0.44];
/** Two narrow wedges of light across the grooves, on a disc 100 wide. */
const SHEEN = 'M50 50L78 9A50 50 0 0 1 90 20Z M50 50L22 91A50 50 0 0 1 10 80Z';

/** A vinyl record: dark, with a visible edge, its grooves catching a little light, and a label in the page's two highlighter colors. */
export function Record({ size, label, hole = true }: { size: number; label?: string; /** Off when something is drawn over the label (the play button). */ hole?: boolean }) {
  const c = useColors();
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {/* A thin lighter edge: on a dark background the black disc alone disappears. */}
      <Circle cx={50} cy={50} r={49.2} fill={c.record} stroke={c.recordRim} strokeWidth={1.4} />
      {GROOVES.map((k) => (
        <Circle key={k} cx={50} cy={50} r={50 * k} fill="none" stroke={c.recordGroove} strokeWidth={0.6} />
      ))}
      <Path d={SHEEN} fill="#FFFFFF" fillOpacity={0.08} />
      <Circle cx={50} cy={50} r={17} fill={label ?? c.recordLabel} />
      <Circle cx={50} cy={50} r={10.5} fill="none" stroke={c.recordRing} strokeWidth={3} />
      {hole ? <Circle cx={50} cy={50} r={1.8} fill={c.record} /> : null}
    </Svg>
  );
}

/**
 * A soft glow in the cover's own colors behind it: the cover drawn again, blurred and a little
 * richer. It's an SVG blur rather than expo-image's `blurRadius`, which keeps the picture's hard
 * edges on iOS, so the glow couldn't spread past the cover.
 */
function CoverGlow({ uri, size, height }: { uri: string; size: number; height: number }) {
  const c = useColors();
  const id = `glow${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const spread = size * 0.35;
  const w = size + spread * 2;
  const h = height + spread * 2;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: -spread, top: -spread + size * 0.05, width: w, height: h, opacity: c.coverGlowOpacity }}>
      <Svg width={w} height={h}>
        <Defs>
          <Filter id={id} x="-50%" y="-50%" width="200%" height="200%">
            <FeColorMatrix type="saturate" values="1.6" />
            <FeGaussianBlur stdDeviation={size * 0.09} />
          </Filter>
        </Defs>
        <SvgImage href={uri} x={spread + size * 0.06} y={spread + height * 0.06} width={size * 0.88} height={height * 0.88} preserveAspectRatio="xMidYMid slice" filter={`url(#${id})`} />
      </Svg>
    </View>
  );
}

/** The record coming out of the sleeve, `peek` of it showing. Already out for anyone with reduced motion on. */
function SlidingRecord({ size, peek, uri }: { size: number; peek: number; uri: string | null }) {
  const slide = useRef(new Animated.Value(0)).current;
  const still = useReduceMotion();
  useEffect(() => {
    if (still === null) return;
    if (still) slide.setValue(1);
    else Animated.timing(slide, { toValue: 1, duration: 700, delay: 150, easing: Easing.out(Easing.back(1.2)), useNativeDriver: true }).start();
  }, [slide, still, uri]);
  return (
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
  );
}

/**
 * An album's cover. With `record`, the record slides halfway out of the sleeve when it first appears
 * (today's album, a pick being sent) and the cover glows in its own colors. `wide` draws a video's
 * 16:9 thumbnail at `size` wide.
 */
export function AlbumArt({ uri, size, record, radius = 10, wide }: { uri: string | null; size: number; record?: boolean; radius?: number; wide?: boolean }) {
  const height = wide ? Math.round((size * 9) / 16) : size;
  const c = useColors();
  const peek = size * 0.34;
  const px = Math.round(size * 2);
  const src = artworkAt(uri, px > 600 ? 600 : px) ?? uri;
  // The outer view holds the glow (an overflow-hidden view would clip it); the inner one clips the
  // picture and draws the hairline edge that keeps a dark cover visible on a dark page.
  const cover = (
    <View style={{ width: size, height, borderRadius: radius }}>
      {record && src ? <CoverGlow uri={artworkAt(uri, 100) ?? src} size={size} height={height} /> : null}
      <View
        style={{
          width: size,
          height,
          borderRadius: radius,
          overflow: 'hidden',
          // Covers set edge to edge (no radius) have no line between them.
          borderWidth: radius ? StyleSheet.hairlineWidth : 0,
          borderColor: c.artEdge,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: c.fill,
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
      <SlidingRecord size={size} peek={peek} uri={uri} />
      {cover}
    </View>
  );
}
