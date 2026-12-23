import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { artworkAt } from '../../shared/links';
import { useColors } from './theme';

const HEIGHT = 560;
/** How far the picture reaches past the layer, so the blur's soft edges fall outside it. */
const BLEED = 240;
/** The blur on a phone, and as a share of a wider window: a fixed one leaves a desktop page with hard bands of the cover's colors. */
const BLUR = 60;
const BLUR_SHARE = 0.14;

/**
 * The album's cover, blown up and blurred behind the top of a page, fading into the background:
 * each day's album lights its own page. Pass it to `Screen` as `backdrop`. A small copy of the
 * artwork is enough, since none of its detail survives the blur.
 */
export function ArtGlow({ uri }: { uri: string | null | undefined }) {
  const c = useColors();
  const { width } = useWindowDimensions();
  const src = artworkAt(uri, 100);
  if (!src) return null;
  return (
    // The page's color is painted here as well as behind: a blend only mixes with what's inside the
    // view around it (on the web every positioned view starts its own stacking context), and with
    // nothing here the light theme's color blend had nothing to take the page's lightness from.
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { height: HEIGHT, overflow: 'hidden', backgroundColor: c.bg }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={[StyleSheet.absoluteFill, { opacity: c.ambientOpacity, mixBlendMode: c.ambientBlend }]}>
        <Image source={{ uri: src }} blurRadius={Math.max(BLUR, Math.round(width * BLUR_SHARE))} contentFit="cover" transition={400} style={{ position: 'absolute', top: -BLEED, left: '-25%', width: '150%', height: HEIGHT + BLEED * 2 }} />
      </View>
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="artGlowFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.3" stopColor={c.bg} stopOpacity={0} />
            <Stop offset="1" stopColor={c.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#artGlowFade)" />
      </Svg>
    </View>
  );
}
