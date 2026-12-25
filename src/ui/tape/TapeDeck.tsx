/**
 * The tape deck: a cassette behind its door, a counter, a line for the whole episode with a flag for
 * each pinned comment, and the keys. Turn a reel to wind the tape, drag along the line for big jumps,
 * or hold a key and it flies. Every size here is in the deck's own units, times `k`.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { formatClock } from '../../../shared/embed';
import { CASSETTE, counterAt, onLine, REELS } from '../../../shared/tape';
import { RATES, usePlayer } from '../../lib/player';
import { Casing } from '../Casing';
import { tap } from '../kit';
import { MachineMark } from '../MachineMark';
import { cassette, font, size as text, turntable, useColors } from '../theme';
import { useTurning } from '../useTurning';
import { Cassette } from './Cassette';
import type { Tape } from './useTape';

export const DECK = { width: 358, height: 404 };
const BACK = 15;
const FORWARD = 30;
const DOOR = { x: 14, y: 14, width: 330, height: 212 };
/** The cassette's corner inside the door. */
const INSET = 10;
/** Holding a key this long winds instead of skipping. */
const HOLD_MS = 260;
/** Light across the door's glass. */
const GLINTS = ['M52 0H96L10 212H-34Z', 'M116 0H128L42 212H30Z'];
const REWIND = 'M13 3v16L2 11zM24 3v16L13 11z';
const AHEAD = 'M13 3v16l11-8zM2 3v16l11-8z';
const PLAY = 'M7 2v18l15-9z';
const PAUSE = 'M6 3h5v16H6zM15 3h5v16h-5z';

export function TapeDeck({ tape, flags, lines, k }: { tape: Tape; /** Where the pinned comments are, in seconds. */ flags: number[]; lines: [string, string]; k: number }) {
  const c = useColors();
  const p = usePlayer();
  const nextRate = RATES[(RATES.indexOf(p.rate) + 1) % RATES.length];
  const { t, length, out } = tape;
  const { box, gesture } = useTurning({
    middles: REELS.map((r) => ({ x: (r.x + INSET) * k, y: (r.y + INSET) * k })),
    onStart: tape.grab,
    onTurn: tape.turn,
    onEnd: tape.letGo,
  });
  const falling = useAnimatedStyle(() => ({ transform: [{ translateY: -230 * k * out.value }] }));
  const at = (x: number, y: number, width: number, height: number) => ({ position: 'absolute', left: x * k, top: y * k, width: width * k, height: height * k }) as const;
  const onKeyDown = (e: { nativeEvent: { key?: string }; preventDefault: () => void }) => {
    const by = { ArrowRight: FORWARD, ArrowUp: FORWARD, ArrowLeft: -BACK, ArrowDown: -BACK }[e.nativeEvent.key ?? ''];
    if (!by) return;
    e.preventDefault();
    tape.skip(by);
  };
  return (
    <GestureHandlerRootView style={{ width: DECK.width * k, height: DECK.height * k }}>
      <View style={{ width: DECK.width * k, height: DECK.height * k, borderRadius: 24 * k, backgroundColor: c.machine, boxShadow: turntable.drop }}>
        <Casing {...DECK} corner={24} k={k} />
        <GestureDetector gesture={gesture}>
          <View
            ref={box}
            collapsable={false}
            accessible
            accessibilityRole="adjustable"
            accessibilityLabel="Tape"
            aria-valuetext={`${formatClock(t)}${length ? ` of ${formatClock(length)}` : ''}${tape.on ? '' : ', paused'}`}
            accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
            onAccessibilityAction={(e) => tape.skip(e.nativeEvent.actionName === 'increment' ? FORWARD : -BACK)}
            tabIndex={0}
            onKeyDown={onKeyDown}
            style={[at(DOOR.x, DOOR.y, DOOR.width, DOOR.height), { borderRadius: 14 * k, backgroundColor: cassette.well, overflow: 'hidden' }]}
          >
            <Animated.View pointerEvents="none" style={[at(INSET, INSET, CASSETTE.width, CASSETTE.height), falling]}>
              <Cassette t={t} length={length} reels={tape.reels} lines={lines} k={k} />
            </Animated.View>
            <Glints k={k} />
          </View>
        </GestureDetector>
        <Counter t={t} k={k} />
        <MachineMark left={182 * k} top={242 * k} width={38 * k} color={c.onMachine} />
        {length ? (
          <Text allowFontScaling={false} style={{ position: 'absolute', right: 16 * k, top: 243 * k, fontFamily: font.semi, fontSize: text.small * k, color: c.onMachine, fontVariant: ['tabular-nums'] }}>
            {formatClock(Math.max(0, length - t))} left
          </Text>
        ) : null}
        <Line tape={tape} flags={flags} k={k} />
        <View style={[at(14, 320, 330, 72), { flexDirection: 'row', gap: 7 * k }]}>
          <Key label={`Back ${BACK} seconds. Hold to rewind.`} glyph={REWIND} words={String(BACK)} width={78} down={tape.winding < 0} k={k} onPress={() => tape.skip(-BACK)} onHold={() => tape.wind(-1)} onLetGo={tape.letGo} />
          <Key label={tape.on ? 'Pause' : 'Play'} glyph={tape.on ? PAUSE : PLAY} down={tape.on} k={k} onPress={tape.toggle} />
          <Key label={`Forward ${FORWARD} seconds. Hold to fast forward.`} glyph={AHEAD} words={String(FORWARD)} width={78} down={tape.winding > 0} k={k} onPress={() => tape.skip(FORWARD)} onHold={() => tape.wind(1)} onLetGo={tape.letGo} />
          <Key label={`Speed ${p.rate}x. Change to ${nextRate}x`} words={`${p.rate}x`} width={60} k={k} onPress={() => p.setRate(nextRate)} />
        </View>
      </View>
    </GestureHandlerRootView>
  );
}

/** The tape deck with its door shut and nothing in it, before the episode is here. */
export function TapeDeckWaiting({ k }: { k: number }) {
  const c = useColors();
  const at = (x: number, y: number, width: number, height: number) => ({ position: 'absolute', left: x * k, top: y * k, width: width * k, height: height * k }) as const;
  return (
    <View style={{ width: DECK.width * k, height: DECK.height * k, borderRadius: 24 * k, backgroundColor: c.machine, boxShadow: turntable.drop }}>
      <Casing {...DECK} corner={24} k={k} />
      <View style={[at(DOOR.x, DOOR.y, DOOR.width, DOOR.height), { borderRadius: 14 * k, backgroundColor: cassette.well, overflow: 'hidden' }]}>
        <Glints k={k} />
      </View>
      <Counter t={0} k={k} />
      <MachineMark left={182 * k} top={242 * k} width={38 * k} color={c.onMachine} />
      <View style={[at(14, 289, LINE.width, 6), { borderRadius: 3 * k, backgroundColor: cassette.shadow }]} />
      <View style={[at(14, 320, 330, 72), { flexDirection: 'row', gap: 7 * k }]}>
        <KeyCap glyph={REWIND} words={String(BACK)} width={78} k={k} />
        <KeyCap glyph={PLAY} k={k} />
        <KeyCap glyph={AHEAD} words={String(FORWARD)} width={78} k={k} />
        <KeyCap width={60} k={k} />
      </View>
    </View>
  );
}

/** The light on the door. */
function Glints({ k }: { k: number }) {
  return (
    <Svg pointerEvents="none" width={DOOR.width * k} height={DOOR.height * k} viewBox={`0 0 ${DOOR.width} ${DOOR.height}`} style={StyleSheet.absoluteFill}>
      {GLINTS.map((d, i) => (
        <Path key={d} d={d} fill={turntable.light} fillOpacity={i ? 0.1 : 0.16} />
      ))}
    </Svg>
  );
}

/** The time so far, a wheel to a digit. */
function Counter({ t, k }: { t: number; k: number }) {
  return (
    <View aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ position: 'absolute', left: 16 * k, top: 238 * k, flexDirection: 'row', alignItems: 'center', gap: 3 * k }}>
      {[...counterAt(t)].map((d, i) =>
        d === ':' ? (
          <View key={i} style={{ gap: 5 * k, paddingHorizontal: k }}>
            <View style={{ width: 3 * k, height: 3 * k, borderRadius: 2 * k, backgroundColor: cassette.well }} />
            <View style={{ width: 3 * k, height: 3 * k, borderRadius: 2 * k, backgroundColor: cassette.well }} />
          </View>
        ) : (
          <View key={i} style={{ width: 20 * k, height: 28 * k, borderRadius: 3 * k, backgroundColor: cassette.well, alignItems: 'center', justifyContent: 'center' }}>
            <Text allowFontScaling={false} style={{ fontFamily: font.semi, fontSize: 17 * k, lineHeight: 22 * k, color: cassette.digit, fontVariant: ['tabular-nums'] }}>
              {d}
            </Text>
          </View>
        ),
      )}
    </View>
  );
}

const LINE = { width: 330, height: 44 };

/** The whole episode as a line. A finger anywhere on it moves the tape there, and catches on a flag. */
function Line({ tape, flags, k }: { tape: Tape; flags: number[]; k: number }) {
  const { t, length } = tape;
  const width = LINE.width * k;
  const caught = React.useRef<number | null>(null);
  const aim = (x: number) => {
    const to = onLine(x, width, length, flags);
    const flag = flags.includes(to) ? to : null;
    if (flag !== null && flag !== caught.current) tap();
    caught.current = flag;
    return to;
  };
  const drag = Gesture.Pan()
    .minDistance(3)
    .runOnJS(true)
    .onStart((e) => {
      tape.grab();
      tape.drag(aim(e.x));
    })
    .onUpdate((e) => void tape.drag(aim(e.x)))
    .onEnd(() => tape.letGo());
  const poke = Gesture.Tap()
    .runOnJS(true)
    .onEnd((e) => {
      tap();
      tape.goTo(aim(e.x));
    });
  const share = length > 0 ? Math.min(1, t / length) : 0;
  if (!length) return null;
  return (
    <GestureDetector gesture={Gesture.Race(drag, poke)}>
      <View collapsable={false} style={{ position: 'absolute', left: 14 * k, top: 270 * k, width, height: LINE.height * k, justifyContent: 'center' }}>
        <View style={{ height: 6 * k, borderRadius: 3 * k, backgroundColor: cassette.shadow }}>
          <View style={{ width: `${share * 100}%`, height: 6 * k, borderRadius: 3 * k, backgroundColor: cassette.key }} />
        </View>
        {flags.map((f, i) => (
          <Svg key={`${f}-${i}`} pointerEvents="none" width={14 * k} height={24 * k} viewBox="0 0 14 24" style={{ position: 'absolute', left: Math.min(1, f / length) * width - 7 * k, top: 9 * k }}>
            <Path d="M1 1H13V16L7 22 1 16Z" fill={cassette.flag} stroke={cassette.onFlag} strokeWidth={1} />
          </Svg>
        ))}
      </View>
    </GestureDetector>
  );
}

/** A piano key: it sits lower while it's down. */
function Key({ label, glyph, words, width, down, k, onPress, onHold, onLetGo }: { label: string; glyph?: string; words?: string; width?: number; down?: boolean; k: number; onPress: () => void; onHold?: () => void; onLetGo?: () => void }) {
  const holding = React.useRef(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      delayLongPress={HOLD_MS}
      onLongPress={
        onHold &&
        (() => {
          tap();
          holding.current = true;
          onHold();
        })
      }
      onPressOut={() => {
        if (!holding.current) return;
        holding.current = false;
        onLetGo?.();
      }}
      style={{ width: width && width * k, flex: width ? undefined : 1, height: 62 * k }}
    >
      {({ pressed }) => <KeyFace glyph={glyph} words={words} low={down || pressed} k={k} />}
    </Pressable>
  );
}

/** A key that can't be pressed yet. */
function KeyCap({ glyph, words, width, k }: { glyph?: string; words?: string; width?: number; k: number }) {
  return (
    <View style={{ width: width && width * k, flex: width ? undefined : 1, height: 62 * k }}>
      <KeyFace glyph={glyph} words={words} k={k} />
    </View>
  );
}

function KeyFace({ glyph, words, low, k }: { glyph?: string; words?: string; low?: boolean; k: number }) {
  return (
    <View style={{ flex: 1, transform: [{ translateY: low ? 6 * k : 0 }], borderTopLeftRadius: 7 * k, borderTopRightRadius: 7 * k, borderBottomLeftRadius: 10 * k, borderBottomRightRadius: 10 * k, backgroundColor: cassette.key, boxShadow: `inset 0 ${1.5 * k}px 0 rgba(255, 255, 255, 0.8), 0 ${(low ? 2 : 8) * k}px 0 ${cassette.shadow}`, alignItems: 'center', justifyContent: 'center' }}>
      {glyph ? (
        <Svg width={26 * k} height={22 * k} viewBox="0 0 26 22">
          <Path d={glyph} fill={cassette.keyInk} />
        </Svg>
      ) : null}
      {words ? (
        <Text allowFontScaling={false} style={{ fontFamily: glyph ? font.semi : font.condensed, fontSize: (glyph ? 13 : 20) * k, lineHeight: (glyph ? 15 : 24) * k, color: cassette.keyInk }}>
          {words}
        </Text>
      ) : null}
    </View>
  );
}
