/** A club's color as a rounded square with its first letter. Squares, so it can't be mistaken for a person's round avatar. */
import React from 'react';
import { Text, View } from 'react-native';
import { font, useColors } from './theme';

export function ClubTile({ name, color, size = 36 }: { name: string; color: string; size?: number }) {
  const c = useColors();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: font.display, fontSize: size * 0.45, color: c.highlightInk }}>{name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}
