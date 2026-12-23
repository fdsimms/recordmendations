import React from 'react';
import Svg, { Polygon } from 'react-native-svg';
import { CHISELS } from './marks';
import { useColors } from './theme';

/** A dab of the title highlighter, to say in a legend what it marks. */
export function MarkSwatch() {
  return (
    <Svg width={26} height={13} viewBox="0 0 100 100" preserveAspectRatio="none">
      <Polygon points={CHISELS[0].join(' ')} fill={useColors().titleMark} />
    </Svg>
  );
}
