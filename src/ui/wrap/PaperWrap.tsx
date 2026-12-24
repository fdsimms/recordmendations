/**
 * A cover in wrapping paper. Drag across it and a strip curls off behind your finger, with a torn
 * white edge and the cover showing through; with half of it gone the rest flies off. shared/tear.ts
 * works out the tear, and this draws it.
 */
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { ClipPath, Defs, G, Image as SvgImage, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { newSheet, shape, TORN_ENOUGH, type Pt, type Scrap } from '../../../shared/tear';
import { rustle, thump } from '../../lib/haptics';
import { useColors, wrapping } from '../theme';
import { throwBits, type Bit, type Box, type Place } from './Flight';
import { Bow, PaperFace, PaperScrap, Ribbon, useSvgId } from './paper';
import { between, clamp, DRAWN_AT, overTime, placeOf, useFrames, type WrapProps } from './shared';
import { Tag } from './Tag';

/** The strip under the finger reaches out of the sheet by up to this much. */
const REACH = 130;
/** A hole nobody can see: iOS takes a clip with nothing in it as no clip at all. */
const NOWHERE = 'M-9 -9L-8 -9L-8 -8Z';
/** The scraps the last of the paper goes in, across and down. */
const PIECES = 4;

export function PaperWrap({ size, paper, art, tag, opener, onOpened }: WrapProps) {
  const c = useColors();
  const k = size / DRAWN_AT;
  const box = useRef<Box>(null);
  const [sheet] = useState(() => newSheet(size));
  const [, setFrame] = useState(0);
  const redraw = useFrames(() => setFrame((n) => n + 1));
  const [gone, setGone] = useState(false);
  const busy = useRef(false);
  const corner = useRef<Place>({ x: 0, y: 0, width: size, height: size });
  const time = useRef(0);
  const inside = useSvgId('hole');
  const lit = useSvgId('lit');
  const curl = useSvgId('curl');
  // The ribbon comes off with the first real tear.
  const untied = useSharedValue(0);
  const loose = useRef(false);

  const locate = () => placeOf(box, (p) => (corner.current = p));
  useEffect(() => {
    opener.current = openItself;
    return () => {
      opener.current = null;
    };
  });

  const down = (p: Pt) => {
    if (gone) return;
    locate();
    time.current = Date.now();
    sheet.down(p);
  };
  const move = (p: Pt) => {
    if (gone) return;
    const now = Date.now();
    const torn = sheet.move(p, (now - time.current) / 1000);
    time.current = now;
    if (torn > 0) {
      rustle();
      if (Math.random() < torn / 40) throwBits([crumb(p)]);
      if (!loose.current && sheet.length() > 26) {
        loose.current = true;
        untied.value = withTiming(1, { duration: 700, easing: Easing.in(Easing.quad) });
      }
    }
    if (sheet.left() < TORN_ENOUGH) finish();
    redraw();
  };
  const up = () => {
    if (gone) return;
    const s = sheet.up();
    if (s) throwBits([strip(s)]);
    redraw();
  };

  const inWindow = (p: Pt) => ({ x: corner.current.x + p.x, y: corner.current.y + p.y });
  const crumb = (p: Pt): Bit => {
    const w = between(8, 16);
    const h = between(6, 13);
    const points = `M0 0L${w * 0.8} ${h * 0.2}L${w} ${h * 0.9}L${w * 0.3} ${h}Z`;
    const piece = (back?: boolean) => <PaperScrap paper={paper} points={points} width={w} height={h} sheet={size} back={back} />;
    return { ...inWindow(p), vx: between(-160, 160), vy: between(-260, -60), width: w, height: h, spin: between(-9, 9), flipping: between(4, 14), front: piece(), back: piece(true) };
  };
  const ragged = (w: number, h: number) => {
    const pts: Pt[] = [];
    for (let i = 0; i <= 6; i++) pts.push({ x: (w * i) / 6, y: between(0, 9) });
    for (let i = 0; i <= 6; i++) pts.push({ x: w - (w * i) / 6, y: h - between(0, 9) });
    return shape(pts);
  };
  const strip = (s: Scrap): Bit => {
    const points = ragged(s.length, s.width);
    const piece = (back?: boolean) => <PaperScrap paper={paper} points={points} width={s.length} height={s.width} sheet={size} back={back} />;
    // It comes away curled over, white side up.
    return { ...inWindow(s.at), vx: clamp(s.velocity.x * 0.35, -420, 420), vy: clamp(s.velocity.y * 0.35, -520, 200) - 120, width: s.length, height: s.width, angle: s.angle, spin: between(-3, 3), flip: 2.7, flipping: between(5, 8), front: piece(), back: piece(true) };
  };

  function finish() {
    if (gone) return;
    const s = sheet.up();
    const bits: Bit[] = s ? [strip(s)] : [];
    const side = size / PIECES;
    for (let row = 0; row < PIECES; row++) {
      for (let col = 0; col < PIECES; col++) {
        const at = { x: (col + 0.5) * side, y: (row + 0.5) * side };
        if (![0, -0.3, 0.3].some((o) => sheet.paperAt({ x: at.x + o * side, y: at.y + o * side }))) continue;
        const w = side * between(1.1, 1.4);
        const points = ragged(w, w);
        const piece = (back?: boolean) => <PaperScrap paper={paper} points={points} width={w} height={w} sheet={size} back={back} />;
        const away = { x: at.x / size - 0.5, y: at.y / size - 0.5 };
        bits.push({ ...inWindow(at), vx: away.x * between(400, 800), vy: away.y * 300 - between(160, 380), width: w, height: w, spin: between(-2.5, 2.5), flipping: between(-2.5, 2.5), front: piece(), back: piece(true) });
      }
    }
    for (let i = 0; i < 10; i++) bits.push(crumb({ x: between(0, size), y: between(0, size * 0.8) }));
    throwBits(bits);
    thump();
    setGone(true);
    // A moment to see the cover before it goes to its place.
    setTimeout(() => placeOf(box, onOpened), 260);
  }

  function openItself() {
    if (gone || busy.current) return;
    busy.current = true;
    const rip = (from: Pt, to: Pt, then: () => void) => {
      down(from);
      overTime(260, (t) => move({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t }), () => {
        up();
        then();
      });
    };
    rip({ x: 20 * k, y: 40 * k }, { x: 380 * k, y: 190 * k }, () => rip({ x: 380 * k, y: 210 * k }, { x: -40 * k, y: 330 * k }, finish));
  }

  const pan = Gesture.Pan()
    .minDistance(1)
    .runOnJS(true)
    .onBegin((e) => down(e))
    .onUpdate((e) => move(e))
    .onFinalize(() => up());

  const flap = gone ? null : sheet.flap();
  // Kept from frame to frame, so only the paths are worked out again while it tears.
  const picture = useMemo(() => (art ? <SvgImage href={{ uri: art }} width={size} height={size} preserveAspectRatio="xMidYMid slice" /> : null), [art, size]);
  return (
    <GestureHandlerRootView style={{ width: size, height: size }}>
      <GestureDetector gesture={pan}>
        <View ref={box} collapsable={false} style={{ width: size, height: size }}>
          {/* Not for touches: a browser would drag the picture away instead. */}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.fill }]}>
            <Image source={art ? { uri: art } : undefined} style={StyleSheet.absoluteFill} contentFit="cover" accessible={false} accessibilityIgnoresInvertColors />
          </View>
          {gone ? null : (
            <>
              <PaperFace paper={paper} size={size} />
              <Svg pointerEvents="none" width={size} height={size} style={StyleSheet.absoluteFill}>
                <Defs>
                  <ClipPath id={inside}>
                    <Path d={sheet.hole.inside || NOWHERE} />
                  </ClipPath>
                  <ClipPath id={lit}>
                    <Path d={sheet.hole.lit || NOWHERE} />
                  </ClipPath>
                </Defs>
                <Path d={sheet.hole.edge || NOWHERE} fill={wrapping.inside} />
                <G clipPath={`url(#${inside})`}>
                  <Rect width={size} height={size} fill={c.fill} />
                  {picture}
                  {/* The paper's shadow falls on the cover along the hole's top and left. */}
                  <Rect width={size} height={size} fill={wrapping.shade} fillOpacity={0.45} />
                  <G clipPath={`url(#${lit})`}>
                    <Rect width={size} height={size} fill={c.fill} />
                    {picture}
                  </G>
                </G>
              </Svg>
            </>
          )}
          <Falling off={untied} turn={-4}>
            <View style={{ position: 'absolute', left: size / 2 - 15 * k, top: 0 }}>
              <Ribbon paper={paper} width={30 * k} height={size} />
            </View>
          </Falling>
          <Falling off={untied} turn={6}>
            <View style={{ position: 'absolute', left: 0, top: 104 * k }}>
              <Ribbon paper={paper} width={size} height={30 * k} />
            </View>
          </Falling>
          <Falling off={untied} turn={14}>
            <Tag {...tag} k={k} style={{ left: 150 * k, top: 176 * k, transform: [{ rotate: '5deg' }] }} />
          </Falling>
          <Falling off={untied} turn={-20}>
            <View style={{ position: 'absolute', left: size / 2 - 75 * k, top: 69 * k }}>
              <Bow paper={paper} width={150 * k} />
            </View>
          </Falling>
          {flap ? (
            <Svg pointerEvents="none" width={size + REACH * 2} height={size + REACH * 2} viewBox={`${-REACH} ${-REACH} ${size + REACH * 2} ${size + REACH * 2}`} style={{ position: 'absolute', left: -REACH, top: -REACH }}>
              <Defs>
                <LinearGradient id={curl} gradientUnits="userSpaceOnUse" x1={flap.from.x} y1={flap.from.y} x2={flap.to.x} y2={flap.to.y}>
                  <Stop offset="0" stopColor={wrapping.insideDeep} />
                  <Stop offset="0.16" stopColor={wrapping.insideLit} />
                  <Stop offset="0.6" stopColor={wrapping.inside} />
                  <Stop offset="0.86" stopColor={wrapping.insideShade} />
                  <Stop offset="1" stopColor={wrapping.inside} />
                </LinearGradient>
              </Defs>
              <G transform="translate(7 12)">
                <Path d={flap.path} fill={wrapping.shade} fillOpacity={0.28} />
              </G>
              <Path d={flap.path} fill={`url(#${curl})`} />
            </Svg>
          ) : null}
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

/** Something tied on, which drops away once `off` goes to 1. */
function Falling({ off, turn, children }: { off: ReturnType<typeof useSharedValue<number>>; turn: number; children: React.ReactNode }) {
  const style = useAnimatedStyle(() => ({ opacity: off.value > 0.98 ? 0 : 1 - off.value * 0.3, transform: [{ translateY: off.value * 620 }, { rotate: `${off.value * turn}deg` }] }));
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
      {children}
    </Animated.View>
  );
}
