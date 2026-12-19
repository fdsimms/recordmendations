import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { artworkAt } from '../../shared/links';
import { useColors } from './theme';

/**
 * A soft wash of the album's own colors behind one tile of a grid, the way `ArtGlow` lights a whole
 * page. Put it first inside the tile: it reaches `bleed` past each edge, so the cover and its text
 * sit on it. A small copy of the artwork is enough, since none of its detail survives the blur.
 */
export function ArtWash({ uri, bleed }: { uri: string | null | undefined; bleed: number }) {
  const c = useColors();
  const src = artworkAt(uri, 100);
  if (!src) return null;
  return (
    // The page's color is painted here too, for the same reason as in `ArtGlow`: a blend only mixes
    // with what's inside the view around it.
    <View
      pointerEvents="none"
      style={{ position: 'absolute', top: -bleed, left: -bleed, right: -bleed, bottom: -bleed, borderRadius: bleed + 8, overflow: 'hidden', backgroundColor: c.bg }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={[StyleSheet.absoluteFill, { opacity: c.tileWashOpacity, mixBlendMode: c.ambientBlend }]}>
        <Image source={{ uri: src }} blurRadius={40} contentFit="cover" transition={400} style={StyleSheet.absoluteFill} />
      </View>
    </View>
  );
}
