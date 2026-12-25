/** A side of the album's record: its grooves, a gap before each song, and the cover on the label. */
import { Image } from 'expo-image';
import React, { memo } from 'react';
import { View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { grooveOf, INNER, OUTER, type Side } from '../../../shared/turntable';
import { turntable, useColors } from '../theme';

/** Its radius, the label's, and the cover's on it. */
export const DISC = 136;
export const LABEL = 46;
const COVER = 42;

/** Not quite even, the way light falls on real ones. */
const GROOVES = Array.from({ length: Math.floor((OUTER - INNER) / 2.4) + 1 }, (_, i) => {
  const r = OUTER - i * 2.4;
  return { r, opacity: 0.35 + 0.35 * Math.abs(Math.sin(r * 3.1)) };
});

/** The vinyl and its grooves, with no songs or label on it. */
export function PlainRecord({ size }: { size: number }) {
  const c = useColors();
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${DISC * 2} ${DISC * 2}`}>
      <Circle cx={DISC} cy={DISC} r={DISC - 0.7} fill={c.record} stroke={c.recordRim} strokeWidth={1.4} />
      {GROOVES.map((g) => (
        <Circle key={g.r} cx={DISC} cy={DISC} r={g.r} fill="none" stroke={c.recordGroove} strokeOpacity={g.opacity} strokeWidth={0.7} />
      ))}
    </Svg>
  );
}

export const Disc = memo(function Disc({ side, other, art, k }: { side: Side; /** The label's other color, for the sides that aren't a record's first. */ other: boolean; art: string | null; k: number }) {
  const c = useColors();
  const size = DISC * 2 * k;
  const label = other ? c.recordRing : c.recordLabel;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox={`0 0 ${DISC * 2} ${DISC * 2}`}>
        <Circle cx={DISC} cy={DISC} r={DISC - 0.7} fill={c.record} stroke={c.recordRim} strokeWidth={1.4} />
        <G fill="none">
          {GROOVES.map((g) => (
            <Circle key={g.r} cx={DISC} cy={DISC} r={g.r} stroke={c.recordGroove} strokeOpacity={g.opacity} strokeWidth={0.7} />
          ))}
          {side.songs.slice(1).map((s) => (
            <G key={s.index}>
              <Circle cx={DISC} cy={DISC} r={grooveOf(side, s.at)} stroke={c.record} strokeWidth={3.4} />
              <Circle cx={DISC} cy={DISC} r={grooveOf(side, s.at)} stroke={turntable.light} strokeOpacity={0.34} strokeWidth={1} />
            </G>
          ))}
        </G>
        <Circle cx={DISC} cy={DISC} r={LABEL} fill={label} />
      </Svg>
      <View style={{ position: 'absolute', left: (DISC - COVER) * k, top: (DISC - COVER) * k, width: COVER * 2 * k, height: COVER * 2 * k, borderRadius: COVER * k, overflow: 'hidden' }}>
        {art ? <Image source={{ uri: art }} style={{ width: '100%', height: '100%' }} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors /> : null}
      </View>
      <View style={{ position: 'absolute', left: (DISC - 11) * k, top: (DISC - 11) * k, width: 22 * k, height: 22 * k, borderRadius: 11 * k, backgroundColor: label }} />
    </View>
  );
});
