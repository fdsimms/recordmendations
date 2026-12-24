/** A person's wrapping paper: their color, with their emoji all over it, or the app's waves when they haven't picked one. */
import React, { memo, useId } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { Person } from '../../../shared/types';
import { personColor, wrapping, type Colors } from '../theme';

export interface Paper {
  color: string;
  emoji: string | null;
  ribbon: { main: string; fold: string; shine: string };
}

export function paperOf(who: Pick<Person, 'name' | 'avatar'>, c: Colors): Paper {
  const color = personColor(who.name, who.avatar, c);
  const pink = color === wrapping.ribbon.main || color === c.pink;
  return { color, emoji: who.avatar?.emoji ?? null, ribbon: pink ? wrapping.otherRibbon : wrapping.ribbon };
}

/** An id of its own for a gradient or a clip: on the web they're shared by the whole page. */
export const useSvgId = (name: string) => `${name}-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;

const ROWS = 5;
/** The emoji's size on a sheet, as a share of it. */
const EMOJI = 0.105;

/** Where the pattern repeats, every other row moved over by half. */
const spots = Array.from({ length: ROWS }, (_, row) => Array.from({ length: ROWS + (row % 2) }, (_, col) => ({ x: (col + (row % 2 ? 0 : 0.5)) / ROWS, y: (row + 0.5) / ROWS, turn: ((row + col) % 3) - 1 }))).flat();

/** Two humps of the wordmark's wave, centered on a point. */
const wave = (x: number, y: number, u: number) => `M${x - u * 2} ${y}q${u / 2} ${-u} ${u} 0t${u} 0t${u} 0t${u} 0`;

/** One emoji or wave from the paper, `size` being the whole sheet's. */
function Mark({ paper, size, x, y, turn }: { paper: Paper; size: number; x: number; y: number; turn: number }) {
  const s = size * EMOJI;
  const box = s * 1.6;
  if (!paper.emoji) {
    return (
      <Svg width={box} height={box} style={{ position: 'absolute', left: x - box / 2, top: y - box / 2 }}>
        <Path d={wave(box / 2, box / 2, size * 0.032)} stroke={wrapping.light} strokeOpacity={0.75} strokeWidth={size * 0.02} strokeLinecap="round" fill="none" />
      </Svg>
    );
  }
  return (
    <Text allowFontScaling={false} style={{ position: 'absolute', left: x - box / 2, top: y - box / 2, width: box, height: box, fontSize: s, lineHeight: box, textAlign: 'center', transform: [{ rotate: `${turn * 20}deg` }] }}>
      {paper.emoji}
    </Text>
  );
}

/** A folded sheet of it, lit from the top left. */
export const PaperFace = memo(function PaperFace({ paper, size, radius = 3 }: { paper: Paper; size: number; radius?: number }) {
  const lit = useSvgId('lit');
  const creases = [
    [0, 0.18, 0.16, 0],
    [0.8, 1, 1, 0.76],
    [0, 0.82, 0.2, 1],
    [0.86, 0, 1, 0.13],
  ];
  return (
    <View pointerEvents="none" style={{ width: size, height: size, overflow: 'hidden', borderRadius: radius, backgroundColor: paper.color }}>
      {spots.map((p, i) => (
        <Mark key={i} paper={paper} size={size} x={p.x * size} y={p.y * size} turn={p.turn} />
      ))}
      <Svg width={size} height={size} viewBox="0 0 100 100" style={StyleSheet.absoluteFill}>
        <Defs>
          <LinearGradient id={lit} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={wrapping.light} stopOpacity={0.28} />
            <Stop offset="0.45" stopColor={wrapping.light} stopOpacity={0} />
            <Stop offset="0.46" stopColor={wrapping.shade} stopOpacity={0} />
            <Stop offset="1" stopColor={wrapping.shade} stopOpacity={0.24} />
          </LinearGradient>
        </Defs>
        <Rect width="100" height="100" fill={`url(#${lit})`} />
        {creases.map(([x1, y1, x2, y2], i) => (
          <React.Fragment key={i}>
            <Line x1={x1 * 100} y1={y1 * 100} x2={x2 * 100} y2={y2 * 100} stroke={wrapping.shade} strokeOpacity={0.16} strokeWidth={0.5} />
            <Line x1={x1 * 100 + 0.5} y1={y1 * 100 + 0.5} x2={x2 * 100 + 0.5} y2={y2 * 100 + 0.5} stroke={wrapping.light} strokeOpacity={0.35} strokeWidth={0.5} />
          </React.Fragment>
        ))}
      </Svg>
    </View>
  );
});

/** A torn-off piece, `width` by `height`, from a sheet that was `sheet` wide. */
export function PaperScrap({ paper, points, width, height, sheet, back }: { paper: Paper; points: string; width: number; height: number; sheet: number; back?: boolean }) {
  return (
    <View style={{ width, height }}>
      <Svg width={width} height={height}>
        <Path d={points} fill={back ? wrapping.inside : paper.color} stroke={wrapping.inside} strokeWidth={2.5} strokeLinejoin="round" />
      </Svg>
      {back || Math.min(width, height) < 40 ? null : <Mark paper={paper} size={sheet} x={width / 2} y={height / 2} turn={1} />}
    </View>
  );
}

/** The ribbon's bow, drawn 150 by 112. */
export function Bow({ paper, width }: { paper: Paper; width: number }) {
  const { main, fold, shine } = paper.ribbon;
  return (
    <Svg width={width} height={(width * 112) / 150} viewBox="0 0 150 112">
      <Path d="M70 50L38 108L52 100L62 111L82 54Z" fill={fold} />
      <Path d="M80 50L112 104L99 98L90 110L68 54Z" fill={main} />
      <Path d="M75 48C58 4 8 -4 5 28C3 60 52 62 75 48Z" fill={main} />
      <Path d="M75 48C58 26 28 14 24 30C22 46 52 54 75 48Z" fill={fold} />
      <Path d="M75 48C92 4 142 -4 145 28C147 60 98 62 75 48Z" fill={main} />
      <Path d="M75 48C92 26 122 14 126 30C128 46 98 54 75 48Z" fill={fold} />
      <Path d="M12 20C22 6 46 12 60 30M138 20C128 6 104 12 90 30" fill="none" stroke={shine} strokeWidth="4" strokeLinecap="round" />
      <Rect x="60" y="33" width="30" height="30" rx="9" fill={main} stroke={fold} strokeWidth="2" />
    </Svg>
  );
}

/** A length of ribbon with its shine along the middle. */
export function Ribbon({ paper, width, height }: { paper: Paper; width: number; height: number }) {
  const id = useSvgId('ribbon');
  const down = height > width;
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2={down ? '1' : '0'} y2={down ? '0' : '1'}>
          <Stop offset="0" stopColor={paper.ribbon.fold} />
          <Stop offset="0.18" stopColor={paper.ribbon.shine} />
          <Stop offset="0.45" stopColor={paper.ribbon.main} />
          <Stop offset="1" stopColor={paper.ribbon.fold} />
        </LinearGradient>
      </Defs>
      <Rect width={width} height={height} fill={`url(#${id})`} />
    </Svg>
  );
}
