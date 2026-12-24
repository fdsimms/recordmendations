/** A cover in a cardboard record mailer: drag the tab across to tear the strip off, and the front drops away. */
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { Pt } from '../../../shared/tear';
import { rustle, thump } from '../../lib/haptics';
import { font, size as text, useColors, wrapping } from '../theme';
import { throwBits, type Box } from './Flight';
import { useSvgId } from './paper';
import { clamp, DRAWN_AT, overTime, placeOf, useFrames, type WrapProps } from './shared';

const REACH = 130;
/** The strip starts this far down, and is this tall. */
const LID = 62;
const STRIP = 32;
/** How far in the cover sits. */
const INSET = 14;
/** Torn this far across, the rest goes by itself. */
const ACROSS_ENOUGH = 0.84;

export function MailerWrap({ size, paper, art, tag, opener, onOpened }: WrapProps) {
  const c = useColors();
  const k = size / DRAWN_AT;
  const cover = useRef<Box>(null);
  const box = useRef<Box>(null);
  const torn = useRef(0);
  const start = useRef<{ x: number; torn: number } | null>(null);
  const hand = useRef<Pt | null>(null);
  const ticks = useRef(0);
  const [, setFrame] = useState(0);
  const redraw = useFrames(() => setFrame((n) => n + 1));
  const [done, setDone] = useState(false);
  const busy = useRef(false);
  const card = useSvgId('card');
  const falling = useSharedValue(0);
  const middle = (LID + STRIP / 2) * k;

  useEffect(() => {
    opener.current = openItself;
    return () => {
      opener.current = null;
    };
  });

  const down = (p: Pt) => {
    if (done) return;
    start.current = { x: p.x, torn: torn.current };
  };
  const move = (p: Pt) => {
    if (done || !start.current) return;
    hand.current = { x: p.x, y: clamp(p.y, 20 * k, (LID + 70) * k) };
    torn.current = Math.max(torn.current, clamp(start.current.torn + (p.x - start.current.x) * 0.92, 0, size));
    const tick = Math.floor(torn.current / 9);
    if (tick > ticks.current) {
      ticks.current = tick;
      rustle();
    }
    if (torn.current > size * ACROSS_ENOUGH) finish();
    redraw();
  };
  const up = () => {
    start.current = null;
  };

  function finish() {
    if (done) return;
    setDone(true);
    thump();
    placeOf(box, (at) => throwBits([{ x: at.x + (hand.current?.x ?? size), y: at.y + (hand.current?.y ?? middle), vx: 260, vy: -420, width: 200 * k, height: 40 * k, spin: 5, flipping: 3, front: <Curl k={k} color={wrapping.kraftInside} />, back: <Curl k={k} color={wrapping.kraft} /> }]));
    falling.value = withTiming(1, { duration: 460, easing: Easing.in(Easing.quad) });
    setTimeout(() => placeOf(cover, onOpened), 480);
  }

  function openItself() {
    if (done || busy.current) return;
    busy.current = true;
    const from = { x: 14 * k, y: middle };
    down(from);
    overTime(420, (t) => move({ x: from.x + t * size, y: from.y - Math.sin(t * 3) * 26 * k }), finish);
  }

  const pan = Gesture.Pan()
    .minDistance(1)
    .runOnJS(true)
    .onBegin((e) => down(e))
    .onUpdate((e) => move(e))
    .onFinalize(() => up());

  const front = useAnimatedStyle(() => ({ opacity: 1 - Math.max(0, falling.value - 0.6) * 2.5, transform: [{ translateY: falling.value * 520 }, { rotate: `${falling.value * 7}deg` }] }));
  const lid = useAnimatedStyle(() => ({ opacity: 1 - falling.value, transform: [{ translateY: falling.value * -90 }, { rotate: `${falling.value * -5}deg` }] }));
  const back = useAnimatedStyle(() => ({ opacity: 1 - falling.value }));

  const t = torn.current;
  const h = hand.current;
  // The strip runs back from the hand, curling more the further it has come.
  const lift = clamp(t * 0.5, 0, 120 * k);
  const curl = !done && h && t > 2 ? `M${t} ${middle}C${t - 6 - lift * 0.35} ${middle - lift} ${h.x + 10 + lift * 0.5} ${h.y - lift * 1.15} ${h.x} ${h.y}` : null;
  const label = { fontFamily: font.semi, fontSize: text.small * k, lineHeight: 19 * k, color: wrapping.onKraft };
  const frontHeight = size - (LID + STRIP) * k;

  return (
    <GestureHandlerRootView style={{ width: size, height: size }}>
      <GestureDetector gesture={pan}>
        <View ref={box} collapsable={false} style={{ width: size, height: size }}>
          <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: 5, backgroundColor: wrapping.mailerDark }, back]} />
          {/* Not for touches: a browser would drag the picture away instead. */}
          <View ref={cover} collapsable={false} pointerEvents="none" style={{ position: 'absolute', left: INSET * k, top: INSET * k, right: INSET * k, bottom: INSET * k, backgroundColor: c.fill }}>
            <Image source={art ? { uri: art } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors />
          </View>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0 }, lid]}>
            <Board width={size} height={LID * k} perforated="bottom" />
          </Animated.View>
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: (LID + STRIP) * k, width: size, height: frontHeight }, front]}>
            <Board width={size} height={frontHeight} perforated="top" />
            <View style={{ position: 'absolute', left: 20 * k, top: 78 * k, right: 20 * k, gap: 2 * k }}>
              <Text allowFontScaling={false} numberOfLines={1} style={label}>
                To {tag.to}
              </Text>
              <Text allowFontScaling={false} numberOfLines={1} style={label}>
                From {tag.from}
              </Text>
              {tag.note ? (
                <Text allowFontScaling={false} numberOfLines={3} style={{ marginTop: 6 * k, fontFamily: font.note, fontSize: text.heading * k, lineHeight: 24 * k, color: wrapping.onKraft }}>
                  {tag.note}
                </Text>
              ) : null}
            </View>
            <Stamp k={k} color={paper.color} emoji={paper.emoji} />
          </Animated.View>
          {done ? null : (
            <Svg pointerEvents="none" width={size + REACH * 2} height={size + REACH * 2} viewBox={`${-REACH} ${-REACH} ${size + REACH * 2} ${size + REACH * 2}`} style={{ position: 'absolute', left: -REACH, top: -REACH }}>
              <Defs>
                <LinearGradient id={card} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={wrapping.kraftLit} />
                  <Stop offset="1" stopColor={wrapping.kraftDeep} />
                </LinearGradient>
              </Defs>
              <Rect x={t} y={LID * k} width={Math.max(0.1, size - t)} height={STRIP * k} fill={`url(#${card})`} />
              {curl ? (
                <G fill="none">
                  <Path d={curl} stroke={wrapping.shade} strokeOpacity={0.25} strokeWidth={(STRIP - 2) * k} transform="translate(6 12)" />
                  <Path d={curl} stroke={wrapping.kraftEdge} strokeWidth={STRIP * k} />
                  <Path d={curl} stroke={wrapping.kraftInside} strokeWidth={(STRIP - 3) * k} />
                </G>
              ) : null}
            </Svg>
          )}
          {done ? null : (
            <View pointerEvents="none" style={{ position: 'absolute', left: (h && t > 2 ? h.x : 12 * k) - 26 * k, top: (h && t > 2 ? h.y : middle) - 19 * k, width: 52 * k, height: 38 * k, borderRadius: 9 * k, alignItems: 'center', justifyContent: 'center', backgroundColor: wrapping.ribbon.main, transform: [{ rotate: t > 2 ? '20deg' : '0deg' }] }}>
              <Text allowFontScaling={false} style={{ fontFamily: font.heading, fontSize: text.small * k, color: wrapping.onTag }}>
                Pull
              </Text>
            </View>
          )}
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

/** A side of the cardboard, with the holes it tears along. */
export function Board({ width, height, perforated }: { width: number; height: number; perforated?: 'top' | 'bottom' }) {
  const id = useSvgId('board');
  const y = perforated === 'top' ? 1 : height - 1;
  return (
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="0.6" y2="1">
          <Stop offset="0" stopColor={wrapping.kraftLit} />
          <Stop offset="0.5" stopColor={wrapping.kraft} />
          <Stop offset="1" stopColor={wrapping.kraftDeep} />
        </LinearGradient>
      </Defs>
      <Rect width={width} height={height} rx={4} fill={`url(#${id})`} />
      {perforated ? <Line x1={0} y1={y} x2={width} y2={y} stroke={wrapping.mailerDark} strokeOpacity={0.55} strokeWidth={2} strokeDasharray="6 5" /> : null}
    </Svg>
  );
}

/** The sender's emoji on a stamp in their color (a record when they have none), postmarked. */
function Stamp({ k, color, emoji }: { k: number; color: string; emoji: string | null }) {
  const c = useColors();
  return (
    <View style={{ position: 'absolute', right: 16 * k, top: 14 * k, width: 150 * k, height: 78 * k }}>
      <Svg width="100%" height="100%" viewBox="0 0 150 78">
        <Rect x="88" y="3" width="58" height="70" fill={wrapping.stamp} stroke={wrapping.stamp} strokeWidth="5" strokeDasharray="5 4" />
        <Rect x="93" y="8" width="48" height="60" fill={color} />
        {emoji ? null : (
          <>
            <Circle cx="117" cy="38" r="19" fill={c.record} />
            <Circle cx="117" cy="38" r="12" fill="none" stroke={c.recordGroove} />
            <Circle cx="117" cy="38" r="7" fill={c.recordLabel} />
          </>
        )}
      </Svg>
      {emoji ? (
        <Text allowFontScaling={false} style={{ position: 'absolute', left: 93 * k, top: 8 * k, width: 48 * k, height: 60 * k, textAlign: 'center', fontSize: 28 * k, lineHeight: 60 * k }}>
          {emoji}
        </Text>
      ) : null}
      <Svg width="100%" height="100%" viewBox="0 0 150 78" style={StyleSheet.absoluteFill}>
        <G fill="none" stroke={wrapping.onKraft} strokeWidth="2.2" strokeOpacity={0.75}>
          <Circle cx="50" cy="38" r="27" />
          <Path d="M76 24q8 -5 16 0t16 0t16 0M78 34q8 -5 16 0t16 0t16 0M78 44q8 -5 16 0t16 0t16 0M76 54q8 -5 16 0t16 0t16 0" />
        </G>
      </Svg>
    </View>
  );
}

/** The strip once it's off, bent like a bow. */
function Curl({ k, color }: { k: number; color: string }) {
  return (
    <Svg width={200 * k} height={40 * k} viewBox="0 0 200 40">
      <Path d="M2 26Q100 -6 180 26L180 38Q100 8 2 38Z" fill={color} />
      <Rect x="170" y="14" width="30" height="26" rx="6" fill={wrapping.ribbon.main} />
    </Svg>
  );
}
