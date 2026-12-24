/** The light on a machine's body (the record player, the tape deck, the TV): brighter at the top left, a front edge along the bottom and a thin bright rim. It goes over the body's own color. */
import React from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { turntable } from './theme';
import { useSvgId } from './wrap/paper';

export function Casing({ width, height, corner = 22, k = 1 }: { width: number; height: number; corner?: number; k?: number }) {
  const id = useSvgId('casing');
  const r = corner;
  const edge = `M1 ${height - r - 2}V${height - r}A${r - 1} ${r - 1} 0 0 0 ${r} ${height - 1}H${width - r}A${r - 1} ${r - 1} 0 0 0 ${width - 1} ${height - r}V${height - r - 5}A${r - 1} ${r - 1} 0 0 1 ${width - r} ${height - 6}H${r}A${r - 1} ${r - 1} 0 0 1 1 ${height - r - 5}Z`;
  return (
    <Svg pointerEvents="none" width={width * k} height={height * k} viewBox={`0 0 ${width} ${height}`} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0.75" y2="1">
          <Stop offset="0" stopColor={turntable.light} stopOpacity={0.24} />
          <Stop offset="0.45" stopColor={turntable.light} stopOpacity={0} />
          <Stop offset="0.46" stopColor={turntable.shade} stopOpacity={0} />
          <Stop offset="1" stopColor={turntable.shade} stopOpacity={0.18} />
        </LinearGradient>
      </Defs>
      <Rect width={width} height={height} rx={r} fill={`url(#${id})`} />
      <Path d={edge} fill={turntable.shade} fillOpacity={0.16} />
      <Rect x={0.5} y={0.5} width={width - 1} height={height - 1} rx={r - 0.5} fill="none" stroke={turntable.light} strokeOpacity={0.35} />
    </Svg>
  );
}
