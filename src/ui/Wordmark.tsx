import React from 'react';
import { Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { font, useColors } from './theme';

/** A hand-drawn-looking wave, `humps` long, as tall as a lowercase letter. */
function Wave({ size, humps, color }: { size: number; humps: number; color: string }) {
  const w = size * 0.42;
  const h = size * 0.3;
  const stroke = size * 0.11;
  let d = `M ${stroke} ${h / 2 + stroke / 2}`;
  for (let i = 0; i < humps; i++) d += ` q ${w / 4} ${-h / 2} ${w / 2} 0 t ${w / 2} 0`;
  return (
    <Svg width={w * humps + stroke * 2} height={h + stroke} style={{ marginBottom: size * 0.12 }}>
      <Path d={d} stroke={color} strokeWidth={stroke} strokeLinecap="round" fill="none" />
    </Svg>
  );
}

/** The name as the old app drew it: "Record~~~~~~" over "~mendations", the waves in pink. */
export function Wordmark({ size = 30 }: { size?: number }) {
  const c = useColors();
  const style = { fontFamily: font.display, fontSize: size, lineHeight: size * 1.05, letterSpacing: -size * 0.03, color: c.ink };
  return (
    <View accessible accessibilityRole="header" accessibilityLabel="Recordmendations">
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: size * 0.06 }}>
        <Text style={style}>Record</Text>
        <Wave size={size} humps={4} color={c.accent} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: size * 0.06, marginLeft: size * 0.5 }}>
        <Wave size={size} humps={1} color={c.accent} />
        <Text style={style}>mendations</Text>
      </View>
    </View>
  );
}
