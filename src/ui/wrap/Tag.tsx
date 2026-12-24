import React from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { font, size, wrapping } from '../theme';

/** Who it's for, who it's from and what they wrote, on a gift tag. `k` is how big the present is beside the one it was drawn for. */
export function Tag({ to, from, note, k, style }: { to: string; from: string; note: string; k: number; style: ViewStyle }) {
  const small = { fontFamily: font.semi, fontSize: size.tiny * k, lineHeight: 16 * k, color: wrapping.onTagSoft };
  return (
    <View style={[{ position: 'absolute', maxWidth: 164 * k, minWidth: 116 * k, paddingVertical: 10 * k, paddingLeft: 24 * k, paddingRight: 14 * k, borderRadius: 6, backgroundColor: wrapping.inside, borderWidth: StyleSheet.hairlineWidth, borderColor: wrapping.insideShade }, style]}>
      <View style={{ position: 'absolute', left: 9 * k, top: 14 * k, width: 8 * k, height: 8 * k, borderRadius: 4 * k, backgroundColor: wrapping.insideDeep }} />
      {/* The present is a drawing, so its words keep to its size. The page says the same in text that grows. */}
      <Text allowFontScaling={false} numberOfLines={1} style={small}>
        For {to}
      </Text>
      <Text allowFontScaling={false} numberOfLines={1} style={small}>
        From {from}
      </Text>
      {note ? (
        <Text allowFontScaling={false} numberOfLines={3} style={{ marginTop: 4 * k, fontFamily: font.note, fontSize: size.body * k, lineHeight: 20 * k, color: wrapping.onTag }}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}
