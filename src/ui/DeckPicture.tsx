/** The button that plays a pick on the tape deck or the TV: a small cassette or a small set, where an album has its record (PlayRow.tsx). While a tape plays its reels turn, and it opens the deck rather than pausing. */
import React, { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { PickPlay } from '../lib/pickPlay';
import { useReduceMotion } from '../lib/useReduceMotion';
import { Icon } from './Icon';
import { tap } from './kit';
import { cassette, television, useColors } from './theme';

/** Drawn 104 wide, about as much of the row as the record takes. */
const SIZE = { tape: { width: 104, height: 68 }, tv: { width: 104, height: 90 } };
const BUTTON = 40;
/** Where the play button's middle is. */
const MIDDLE = { tape: { x: 52, y: 42 }, tv: { x: 40, y: 54 } };
/** One turn of a reel, as slow as the deck's. */
const TURN_MS = 4200;

export function DeckPicture({ play, deck }: { play: PickPlay; deck: 'tape' | 'tv' }) {
  const c = useColors();
  const { width, height } = SIZE[deck];
  const { x, y } = MIDDLE[deck];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={play.label}
      onPress={() => {
        tap();
        play.press();
      }}
      style={({ pressed }) => ({ width, height, opacity: pressed ? 0.8 : 1 })}
    >
      {deck === 'tape' ? <Tape playing={play.playing} /> : <Television />}
      {play.playing ? null : (
        <View style={{ position: 'absolute', left: x - BUTTON / 2, top: y - BUTTON / 2, width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, backgroundColor: c.recordLabel, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="play" size={20} color={c.onRecordLabel} fill={c.onRecordLabel} />
        </View>
      )}
    </Pressable>
  );
}

const REELS = [30, 74];

function Tape({ playing }: { playing: boolean }) {
  const c = useColors();
  const still = useReduceMotion() !== false;
  const turn = useSharedValue(0);
  useEffect(() => {
    if (!playing || still) return;
    turn.value = 0;
    turn.value = withRepeat(withTiming(360, { duration: TURN_MS, easing: Easing.linear }), -1);
    return () => cancelAnimation(turn);
  }, [playing, still, turn]);
  const round = useAnimatedStyle(() => ({ transform: [{ rotate: `${turn.value}deg` }] }));
  return (
    <>
      <Svg width={104} height={68} viewBox="0 0 104 68">
        <Rect x={0.75} y={0.75} width={102.5} height={66.5} rx={7} fill={c.record} stroke={c.recordRim} strokeWidth={1.5} />
        <Rect x={8} y={6} width={88} height={14} rx={2} fill={cassette.paper} />
        <Rect x={8} y={6} width={88} height={4} rx={2} fill={c.artistMark} />
        <Rect x={14} y={25} width={76} height={34} rx={17} fill={cassette.tape} />
        <Path d="M30 67.2 34 62H70L74 67.2Z" fill={c.recordRim} />
      </Svg>
      {REELS.map((x) => (
        <Animated.View key={x} style={[{ position: 'absolute', left: x - 11, top: 31, width: 22, height: 22 }, round]}>
          <Svg width={22} height={22} viewBox="-11 -11 22 22">
            <Circle r={11} fill={cassette.hub} />
            <Circle r={7} fill={cassette.well} />
            {[0, 60, 120, 180, 240, 300].map((a) => (
              <Rect key={a} x={-1.4} y={-7.6} width={2.8} height={3.8} fill={cassette.hub} transform={`rotate(${a})`} />
            ))}
          </Svg>
        </Animated.View>
      ))}
    </>
  );
}

function Television() {
  const c = useColors();
  return (
    <Svg width={104} height={90} viewBox="0 0 104 90">
      <Path d="M48 20 30 3M56 20 76 6" stroke={c.recordRim} strokeWidth={2} strokeLinecap="round" />
      <Rect x={16} y={80} width={14} height={9} rx={3} fill={c.record} />
      <Rect x={74} y={80} width={14} height={9} rx={3} fill={c.record} />
      <Rect x={0.75} y={19.75} width={102.5} height={64.5} rx={11} fill={c.artistMark} stroke={c.recordRim} strokeWidth={1.5} />
      <Rect x={8} y={27} width={64} height={50} rx={8} fill={television.bezel} />
      <Circle cx={87} cy={39} r={9} fill={television.dial} stroke={television.dialShade} strokeWidth={1.5} />
      <Rect x={86} y={32} width={2} height={7} rx={1} fill={television.dialDark} />
      <Path d="M80 57H94M80 63H94M80 69H94" stroke={television.dialDark} strokeOpacity={0.5} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}
