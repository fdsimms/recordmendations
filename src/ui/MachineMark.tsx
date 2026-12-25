/** The maker's mark on the record player, the tape deck and the TV: the two waves on the app's icon, the same shapes scripts/make-icons.mjs draws. */
import React from 'react';
import Svg, { Path } from 'react-native-svg';

const BOX = { width: 368, height: 194 };
const WAVE = 'q55 -66 110 0t110 0t110 0';

export function MachineMark({ left, top, width, color }: { left: number; top: number; width: number; color: string }) {
  return (
    <Svg pointerEvents="none" aria-hidden width={width} height={(width * BOX.height) / BOX.width} viewBox={`0 0 ${BOX.width} ${BOX.height}`} style={{ position: 'absolute', left, top }}>
      <Path d={`M19 52${WAVE}`} fill="none" stroke={color} strokeWidth={38} strokeLinecap="round" />
      <Path d={`M19 142${WAVE}`} fill="none" stroke={color} strokeOpacity={0.4} strokeWidth={38} strokeLinecap="round" />
    </Svg>
  );
}
