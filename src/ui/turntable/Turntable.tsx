/**
 * The record player: a deck in the album's color, its record on the platter, and the arm. Drag the
 * arm onto the record to play from there and back to its rest to stop; tap the record, or the button,
 * to pause and play, or the arm's rest to put it back. Every size here is in the deck's own units
 * (shared/turntable.ts), times `k`.
 */
import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedReaction, useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';
import { angleToward, ARM, CENTER, FIRST, grooveOf, needleAt, PIVOT, type Side } from '../../../shared/turntable';
import { Casing } from '../Casing';
import { Icon } from '../Icon';
import { tap } from '../kit';
import { MachineMark } from '../MachineMark';
import { font, size as text, turntable, useColors } from '../theme';
import { Disc, DISC, LABEL as RECORD_LABEL, PlainRecord } from './Disc';
import type { Deck } from './useDeck';

export const DECK = { width: 358, height: 350 };
const PLATTER = 144;
const BUTTON = 52;
/** The arm's rest is drawn small, so its touch area reaches well past it, mostly away from the record. */
const REST_TAP = { left: PIVOT.x - 24, top: 164, width: 58, height: 48 };
/** The arm's touch area: a finger's width around it, down past the needle, turning with it. */
const HAND = { width: 76, above: 26, height: 26 + ARM + 46 };

/** Two soft wedges of light that stay put while the record turns under them. */
const wedge = (r: number, from: number, to: number) => {
  const at = (deg: number) => `${DISC + r * Math.sin((deg * Math.PI) / 180)} ${DISC - r * Math.cos((deg * Math.PI) / 180)}`;
  return `M${DISC} ${DISC}L${at(from)}A${r} ${r} 0 0 1 ${at(to)}Z`;
};
const SHINE = [
  [34, 72],
  [40, 66],
  [46, 60],
  [212, 254],
  [220, 246],
].map(([a, b]) => wedge(DISC, a, b));

export interface TurntableProps {
  deck: Deck;
  side: Side;
  /** The label's other color, for the back of a record. */
  back: boolean;
  art: string | null;
  k: number;
  /** What it says beside the needle while it's held: the song, and where in it. */
  aimText: { title: string; from: string } | null;
  /** What the needle is on, for a screen reader. */
  needleText: string;
  /** Moves the needle a song on or back, for anyone who can't drag it. */
  onStep: (by: 1 | -1) => void;
}

export function Turntable({ deck, side, back, art, k, aimText, needleText, onStep }: TurntableProps) {
  const c = useColors();
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const corner = useRef<{ x: number; y: number } | null>(null);
  /** How far the finger is from the middle of the arm, as an angle, so picking it up doesn't move it. */
  const off = useRef<number | null>(null);
  const { arm, lift, flip, spin } = deck;
  /** The arm is off its rest, so the rest can be tapped. While it's on it, a touch there is the arm's. */
  const [away, setAway] = useState(false);
  useAnimatedReaction(
    () => arm.value > FIRST / 2,
    (is, was) => {
      if (is !== was) runOnJS(setAway)(is);
    },
  );
  const caught = deck.held?.caught ?? null;
  const ring = caught === null ? null : grooveOf(side, side.songs[caught].at);

  const pan = Gesture.Pan()
    .minDistance(4)
    .runOnJS(true)
    .onBegin(() => {
      corner.current = null;
      off.current = null;
      box.current?.measureInWindow((x, y) => (corner.current = { x, y }));
    })
    .onStart((e) => {
      if (!deck.grab()) return;
      follow(e.absoluteX, e.absoluteY);
    })
    .onUpdate((e) => follow(e.absoluteX, e.absoluteY))
    .onFinalize(() => deck.drop());
  // The arm lies over the record, so a tap on it is a tap on the record.
  const poke = Gesture.Tap().runOnJS(true).onEnd(press(deck.toggle));
  function follow(x: number, y: number) {
    if (!corner.current) return;
    const hand = angleToward({ x: (x - corner.current.x) / k, y: (y - corner.current.y) / k });
    off.current ??= hand - arm.value;
    deck.drag(hand - off.current);
  }

  const turned = useAnimatedStyle(() => ({ transform: [{ translateY: -16 * k * flip.value }, { scaleX: 1 - 0.98 * flip.value }, { scaleY: 1 + 0.05 * flip.value }] }));
  const spun = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));
  const glint = useAnimatedStyle(() => ({ opacity: 1 - flip.value }));
  const held = useAnimatedStyle(() => ({ transform: [{ rotate: `${arm.value}rad` }, { scale: 1 + lift.value * 0.035 }] }));
  const cast = useAnimatedStyle(() => ({ transform: [{ translateX: (3 + lift.value * 7) * k }, { translateY: (4 + lift.value * 11) * k }, { rotate: `${arm.value}rad` }] }));
  const beside = useAnimatedStyle(() => {
    const n = needleAt(arm.value);
    return { transform: [{ translateX: Math.max(92, Math.min(262, n.x - 6)) * k }, { translateY: (n.y - 44) * k }] };
  });

  const round = (x: number, y: number, r: number) => ({ position: 'absolute', left: (x - r) * k, top: (y - r) * k, width: r * 2 * k, height: r * 2 * k, borderRadius: r * k }) as const;
  const hand = { position: 'absolute', left: (PIVOT.x - HAND.width / 2) * k, top: (PIVOT.y - HAND.above) * k, width: HAND.width * k, height: HAND.height * k, transformOrigin: `${(HAND.width / 2) * k}px ${HAND.above * k}px` } as const;
  const onKeyDown = (e: { nativeEvent: { key?: string }; preventDefault: () => void }) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.nativeEvent.key ?? ''];
    if (!by) return;
    e.preventDefault();
    onStep(by > 0 ? 1 : -1);
  };

  return (
    <GestureHandlerRootView style={{ width: DECK.width * k, height: DECK.height * k }}>
      <View ref={box} collapsable={false} style={{ width: DECK.width * k, height: DECK.height * k, borderRadius: 22 * k, backgroundColor: c.machine, boxShadow: turntable.drop }}>
        <Casing {...DECK} k={k} />
        <MachineMark left={17 * k} top={14 * k} width={38 * k} color={c.onMachine} />
        <View style={{ ...round(CENTER.x, CENTER.y, PLATTER), backgroundColor: turntable.platter, borderWidth: 3 * k, borderColor: turntable.platterRim }} />
        {/* A tap anywhere on the record, which the button does for a screen reader. */}
        <Pressable accessible={false} tabIndex={-1} aria-hidden onPress={press(deck.toggle)} style={round(CENTER.x, CENTER.y, DISC)}>
          <Animated.View style={turned}>
            <Animated.View style={spun}>
              <Disc side={side} other={back} art={art} k={k} />
            </Animated.View>
          </Animated.View>
        </Pressable>
        <Animated.View pointerEvents="none" style={[round(CENTER.x, CENTER.y, DISC), glint]}>
          <Svg width="100%" height="100%" viewBox={`0 0 ${DISC * 2} ${DISC * 2}`}>
            {SHINE.map((d) => (
              <Path key={d} d={d} fill={turntable.light} fillOpacity={0.045} />
            ))}
          </Svg>
        </Animated.View>
        {ring === null ? null : <View pointerEvents="none" style={{ ...round(CENTER.x, CENTER.y, ring + 1.5), borderWidth: 3 * k, borderColor: c.titleMark }} />}
        <View pointerEvents="none" style={{ ...round(CENTER.x, CENTER.y, 4), backgroundColor: turntable.pivotCap }} />
        {/* What the arm rests on. */}
        <View pointerEvents="none" style={{ position: 'absolute', left: (PIVOT.x - 12) * k, top: 182 * k, width: 24 * k, height: 12 * k, borderRadius: 6 * k, backgroundColor: turntable.dark }} />
        <Animated.View pointerEvents="none" style={[hand, { opacity: 0.26 }, cast]}>
          <ArmArt k={k} shadow />
        </Animated.View>
        <GestureDetector gesture={Gesture.Race(pan, poke)}>
          <Animated.View
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Needle"
            aria-valuetext={needleText}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => onStep(e.nativeEvent.actionName === 'increment' ? 1 : -1)}
            tabIndex={0}
            onKeyDown={onKeyDown}
            style={[hand, held]}
          >
            <ArmArt k={k} />
          </Animated.View>
        </GestureDetector>
        <View pointerEvents="none" style={{ ...round(PIVOT.x, PIVOT.y, 25), backgroundColor: turntable.pivot, borderWidth: 1, borderColor: turntable.light, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 34 * k, height: 34 * k, borderRadius: 17 * k, backgroundColor: turntable.dark, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: 16 * k, height: 16 * k, borderRadius: 8 * k, backgroundColor: turntable.pivotCap }} />
          </View>
        </View>
        {away ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Put the needle back"
            onPress={press(deck.stop)}
            style={{ position: 'absolute', left: REST_TAP.left * k, top: REST_TAP.top * k, width: REST_TAP.width * k, height: REST_TAP.height * k }}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={deck.on ? 'Pause' : 'Play'}
          onPress={press(deck.toggle)}
          style={({ pressed }) => ({ ...round(PIVOT.x, 310, BUTTON / 2), backgroundColor: c.titleMark, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
        >
          <Icon name={deck.on ? 'pause' : 'play'} size={22 * k} color={c.onTitleMark} fill={c.onTitleMark} />
        </Pressable>
        {aimText ? (
          <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0 }, beside]}>
            <View style={{ position: 'absolute', bottom: 0, width: 220, left: -110, alignItems: 'center' }}>
              <View style={{ maxWidth: 220, borderRadius: 12, paddingVertical: 7, paddingHorizontal: 12, backgroundColor: turntable.bubble, boxShadow: turntable.drop }}>
                <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ fontFamily: font.semi, fontSize: text.small, color: turntable.onBubble }}>
                  {aimText.title}
                </Text>
                {aimText.from ? (
                  <Text numberOfLines={1} maxFontSizeMultiplier={1.4} style={{ fontSize: text.small, color: turntable.onBubble }}>
                    {aimText.from}
                  </Text>
                ) : null}
              </View>
            </View>
          </Animated.View>
        ) : null}
      </View>
    </GestureHandlerRootView>
  );
}

/** The record player with a plain record on it and the arm on its rest, before the album is here. `label` goes in the middle of the record. */
export function TurntableWaiting({ k, label }: { k: number; label: (size: number) => React.ReactNode }) {
  const c = useColors();
  const round = (x: number, y: number, r: number) => ({ position: 'absolute', left: (x - r) * k, top: (y - r) * k, width: r * 2 * k, height: r * 2 * k, borderRadius: r * k }) as const;
  const size = RECORD_LABEL * 2 * k;
  return (
    <View style={{ width: DECK.width * k, height: DECK.height * k, borderRadius: 22 * k, backgroundColor: c.machine, boxShadow: turntable.drop }}>
      <Casing {...DECK} k={k} />
      <MachineMark left={17 * k} top={14 * k} width={38 * k} color={c.onMachine} />
      <View style={{ ...round(CENTER.x, CENTER.y, PLATTER), backgroundColor: turntable.platter, borderWidth: 3 * k, borderColor: turntable.platterRim }} />
      <View style={round(CENTER.x, CENTER.y, DISC)}>
        <PlainRecord size={DISC * 2 * k} />
      </View>
      <View style={round(CENTER.x, CENTER.y, RECORD_LABEL)}>{label(size)}</View>
      <View style={{ ...round(CENTER.x, CENTER.y, 4), backgroundColor: turntable.pivotCap }} />
      <View style={{ position: 'absolute', left: (PIVOT.x - 12) * k, top: 182 * k, width: 24 * k, height: 12 * k, borderRadius: 6 * k, backgroundColor: turntable.dark }} />
      <View style={{ position: 'absolute', left: (PIVOT.x - HAND.width / 2) * k, top: (PIVOT.y - HAND.above) * k }}>
        <ArmArt k={k} />
      </View>
      <View style={{ ...round(PIVOT.x, PIVOT.y, 25), backgroundColor: turntable.pivot, borderWidth: 1, borderColor: turntable.light, alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 34 * k, height: 34 * k, borderRadius: 17 * k, backgroundColor: turntable.dark }} />
      </View>
    </View>
  );
}

const press = (then: () => void) => () => {
  tap();
  then();
};

/** The arm hanging straight down from its pivot, which is `HAND.above` below the top. Its head is the label's color, the one that always shows on the record. */
function ArmArt({ k, shadow }: { k: number; shadow?: boolean }) {
  const c = useColors();
  const x = HAND.width / 2;
  const y = HAND.above;
  const paint = (color: string) => (shadow ? turntable.shade : color);
  return (
    <Svg pointerEvents="none" width={HAND.width * k} height={HAND.height * k} viewBox={`0 0 ${HAND.width} ${HAND.height}`}>
      <Rect x={x - 9} y={0} width={18} height={14} rx={5} fill={paint(turntable.dark)} />
      <Path d={`M${x} ${y}V${y + ARM - 16}`} stroke={paint(turntable.metalShade)} strokeWidth={8} strokeLinecap="round" />
      <Path d={`M${x - 2} ${y}V${y + ARM - 18}`} stroke={paint(turntable.metal)} strokeWidth={3} strokeLinecap="round" />
      <Path d={`M${x - 10} ${y + ARM - 22}h20l-2 34q-8 5 -16 0z`} fill={paint(c.recordLabel)} />
      <Path d={`M${x - 7} ${y + ARM - 17}h4l-1 25h-2z`} fill={paint(turntable.light)} fillOpacity={0.45} />
    </Svg>
  );
}
