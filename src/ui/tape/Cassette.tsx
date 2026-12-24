/** The cassette: a clear shell in the album's color, a paper label with who it's for in handwriting, and the tape going from one reel to the other. Drawn 310 by 192 (shared/tape.ts), times `k`. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { CASSETTE, HUB, REELS, reelsAt } from '../../../shared/tape';
import { cassette, font, size, useColors } from '../theme';

const { width: W, height: H } = CASSETTE;
const TEETH = [0, 60, 120, 180, 240, 300];
const SCREWS = [
  [12, 12],
  [W - 12, 12],
  [12, H - 12],
  [W - 12, H - 12],
];
const LABEL = { x: 20, y: 10, width: 270, height: 52 };

export interface CassetteProps {
  t: number;
  length: number;
  reels: [SharedValue<number>, SharedValue<number>];
  /** What's written on the label. */
  lines: [string, string];
  k: number;
}

export function Cassette({ t, length, reels, lines, k }: CassetteProps) {
  const c = useColors();
  const packs = reelsAt(t, length);
  return (
    <View style={{ width: W * k, height: H * k }}>
      <Svg width={W * k} height={H * k} viewBox={`0 0 ${W} ${H}`} style={StyleSheet.absoluteFill}>
        <Rect width={W} height={H} rx={12} fill={cassette.shell} />
        <Rect width={W} height={H} rx={12} fill={c.titleMark} fillOpacity={0.42} />
        <Rect x={1} y={1} width={W - 2} height={H - 2} rx={11} fill="none" stroke={cassette.shell} strokeWidth={2} />
        {REELS.map((r, i) => (
          <React.Fragment key={r.x}>
            <Circle cx={r.x} cy={r.y} r={packs[i]} fill={cassette.tape} />
            <Circle cx={r.x} cy={r.y} r={packs[i]} fill="none" stroke={cassette.tapeLit} strokeWidth={1} />
            {[0.86, 0.72, 0.58].map((s) => (packs[i] * s > HUB ? <Circle key={s} cx={r.x} cy={r.y} r={packs[i] * s} fill="none" stroke={cassette.tapeLine} strokeWidth={0.7} /> : null))}
          </React.Fragment>
        ))}
        <Path d="M62 192 74 160H236L248 192Z" fill={cassette.shell} />
        <Path d="M62 192 74 160H236L248 192Z" fill={c.titleMark} fillOpacity={0.62} stroke={cassette.shell} strokeWidth={1.5} />
        {[...SCREWS.map(([x, y]) => [x, y, 2.5]), [100, 177, 5], [210, 177, 5], [155, 177, 3.5]].map(([x, y, r]) => (
          <Circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill={cassette.screw} />
        ))}
        <Rect {...LABEL} rx={5} fill={cassette.paper} />
        <Rect x={LABEL.x} y={LABEL.y} width={LABEL.width} height={8} rx={4} fill={c.artistMark} />
        <Path d="M28 40H282M28 57H282" stroke={cassette.rule} />
      </Svg>
      {REELS.map((r, i) => (
        <Hub key={r.x} turn={reels[i]} x={r.x} y={r.y} k={k} />
      ))}
      {/* It's a drawing, so its words keep to its size. The page says the same in text that grows. */}
      {lines.map((line, i) => (
        <Text key={i} allowFontScaling={false} numberOfLines={1} style={{ position: 'absolute', left: 28 * k, width: 252 * k, top: (i ? 38 : 21) * k, fontFamily: font.note, fontSize: size.body * k, lineHeight: 17 * k, color: cassette.ink }}>
          {line}
        </Text>
      ))}
    </View>
  );
}

/** A hub's teeth, turning. One is marked, so a slow turn shows. */
function Hub({ turn, x, y, k }: { turn: SharedValue<number>; x: number; y: number; k: number }) {
  const round = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}rad` }] }));
  const d = HUB * 2;
  return (
    <Animated.View style={[{ position: 'absolute', left: (x - HUB) * k, top: (y - HUB) * k, width: d * k, height: d * k }, round]}>
      <Svg width={d * k} height={d * k} viewBox={`${-HUB} ${-HUB} ${d} ${d}`}>
        <Circle r={HUB} fill={cassette.hub} />
        <Circle r={13} fill={cassette.well} />
        {TEETH.map((a) => (
          <Rect key={a} x={-2.5} y={-14} width={5} height={7} fill={cassette.hub} transform={`rotate(${a})`} />
        ))}
        <Rect x={-1.5} y={-19} width={3} height={4} rx={1} fill={cassette.hubMark} />
      </Svg>
    </Animated.View>
  );
}

