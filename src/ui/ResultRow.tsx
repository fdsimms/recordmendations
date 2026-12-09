/** One album or episode in a list you pick from: its cover, title and a line under it, with an arrow. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { AlbumArt } from './AlbumArt';
import { Icon } from './Icon';
import { T } from './kit';
import { font, space, useColors } from './theme';

export function ResultRow({ art, title, detail, onPress, busy }: { art: string | null; title: string; detail: string; onPress: () => void; busy: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: 4, opacity: pressed || busy ? 0.6 : 1 })}>
      <AlbumArt uri={art} size={56} radius={6} />
      <View style={{ flex: 1 }}>
        <T numberOfLines={1} style={{ fontFamily: font.semi }}>
          {title}
        </T>
        <T v="small" soft numberOfLines={1}>
          {detail}
        </T>
      </View>
      <Icon name="chevronRight" size={18} color={c.inkFaint} />
    </Pressable>
  );
}
