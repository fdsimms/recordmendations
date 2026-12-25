/**
 * The TV: a set in the album's color with an aerial, a switch and a dial, around YouTube's own player.
 * It comes on as a line of light that opens into the picture, and goes off to a dot. YouTube asks that
 * its player is never covered and never smaller than 200 points, so the light shows only while the
 * picture isn't there, and the set grows around the picture instead of being scaled.
 */
import React, { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { formatClock } from '../../../shared/embed';
import { useReduceMotion } from '../../lib/useReduceMotion';
import { Casing } from '../Casing';
import { tap } from '../kit';
import { MachineMark } from '../MachineMark';
import { font, size, space, television, turntable, useColors } from '../theme';
import { useTurning } from '../useTurning';
import { useSvgId } from '../wrap/paper';
import { TvScreen } from './TvScreen';
import type { Tv } from './useTv';

/** YouTube's least size for its player. */
const LEAST = 200;
/** Around the picture, and the panel under it. */
const BEZEL = 6;
const FRAME = 12;
/** The black under the picture, where the mark goes. */
const CHIN = 12;
const MARK = 26;
const PANEL = 122;
const DIAL = 98;
const STEP = 10;
/** A picture squashed to a line, or a line to a dot. */
const THIN = 0.012;

export const AERIAL = 58;
export const setSize = (width: number) => {
  const screen = { width: width - FRAME * 2, height: Math.max(LEAST, ((width - FRAME * 2) * 9) / 16) };
  return { screen, height: screen.height + FRAME + CHIN + BEZEL + PANEL };
};

export function TvSet({ tv, video, title, width }: { tv: Tv; video: string; title: string; width: number }) {
  const calm = useReduceMotion() === true;
  const { screen } = setSize(width);
  const { on } = tv;
  /** The picture: how tall it is and whether it's there. The line of light: how wide, and how bright. */
  const tall = useSharedValue(THIN);
  const there = useSharedValue(0);
  const wide = useSharedValue(THIN);
  const bright = useSharedValue(0);
  const first = React.useRef(true);
  useEffect(() => {
    if (first.current && !on) {
      first.current = false;
      return;
    }
    first.current = false;
    if (calm) {
      tall.value = 1;
      there.value = on ? 1 : 0;
      return;
    }
    const quick = { duration: 220, easing: Easing.out(Easing.quad) };
    if (on) {
      bright.value = 1;
      wide.value = THIN;
      tall.value = THIN;
      wide.value = withTiming(1, quick);
      bright.value = withDelay(220, withTiming(0, { duration: 1 }));
      there.value = withDelay(220, withTiming(1, { duration: 1 }));
      tall.value = withDelay(220, withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) }));
      return;
    }
    tall.value = withTiming(THIN, { duration: 190, easing: Easing.in(Easing.quad) });
    there.value = withDelay(190, withTiming(0, { duration: 1 }));
    bright.value = withDelay(190, withSequence(withTiming(1, { duration: 1 }), withDelay(230, withTiming(0, { duration: 160 }))));
    wide.value = withSequence(withTiming(1, { duration: 1 }), withDelay(190, withTiming(THIN, { duration: 230, easing: Easing.in(Easing.quad) })));
  }, [on, calm]);
  const picture = useAnimatedStyle(() => ({ opacity: there.value, transform: [{ scaleY: tall.value }] }));
  const beam = useAnimatedStyle(() => ({ opacity: bright.value, transform: [{ scaleX: wide.value }] }));

  return (
    <Body
      width={width}
      panel={<Panel tv={tv} top={PANEL_TOP(screen.height)} />}
    >
      {tv.from === null ? null : (
        <Animated.View pointerEvents={on ? 'auto' : 'none'} aria-hidden={!on} accessibilityElementsHidden={!on} importantForAccessibility={on ? 'auto' : 'no-hide-descendants'} style={[StyleSheet.absoluteFill, picture]}>
          <TvScreen key={tv.tries} ref={tv.remote} video={video} from={tv.from} title={title} onSays={tv.hear} />
        </Animated.View>
      )}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: screen.height / 2 - 1.5, height: 3, borderRadius: 2, backgroundColor: television.beam, boxShadow: `0 0 14px 4px ${television.beam}` }, beam]} />
    </Body>
  );
}

const PANEL_TOP = (screen: number) => screen + FRAME + CHIN + BEZEL;

/** The TV switched off, before the video is here. */
export function TvWaiting({ width }: { width: number }) {
  return (
    <Body
      width={width}
      panel={
        <View style={{ position: 'absolute', left: space.lg, right: space.lg, top: PANEL_TOP(setSize(width).screen.height), height: PANEL - 8, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Speaker />
          <View style={{ width: 104, height: 36, marginTop: 48, borderRadius: 18, backgroundColor: television.dialDark }} />
          <View style={{ width: DIAL, height: DIAL, borderRadius: DIAL / 2, backgroundColor: television.dialDark }} />
        </View>
      }
    />
  );
}

/** The set itself: its aerial and feet, the case, the glass with `children` on it, and the panel under it. */
function Body({ width, panel, children }: { width: number; panel: React.ReactNode; children?: React.ReactNode }) {
  const c = useColors();
  const { screen, height } = setSize(width);
  return (
    <View style={{ width, paddingTop: AERIAL - 4 }}>
      <Aerial width={width} />
      <View style={{ position: 'absolute', left: width * 0.12, right: width * 0.12, bottom: -11, height: 18, flexDirection: 'row', justifyContent: 'space-between' }}>
        {[0, 1].map((i) => (
          <View key={i} style={{ width: 44, height: 18, borderRadius: 7, backgroundColor: television.dialDark }} />
        ))}
      </View>
      <View style={{ width, height, borderRadius: 28, backgroundColor: c.machine, boxShadow: turntable.drop }}>
        <Casing width={width} height={height} corner={28} />
        <View style={{ position: 'absolute', left: BEZEL, right: BEZEL, top: BEZEL, height: screen.height + FRAME + CHIN, borderRadius: 22, backgroundColor: television.bezel }} />
        <MachineMark left={(width - MARK) / 2} top={FRAME + screen.height + 2} width={MARK} color={turntable.pivot} />
        <View style={{ position: 'absolute', left: FRAME, top: FRAME, ...screen, overflow: 'hidden' }}>
          <Glass {...screen} />
          {children}
        </View>
        {panel}
      </View>
    </View>
  );
}

function Aerial({ width }: { width: number }) {
  const c = useColors();
  return (
    <Svg pointerEvents="none" width={160} height={62} viewBox="0 0 160 62" style={{ position: 'absolute', left: width / 2 - 80, top: 0 }}>
      <Path d="M74 54 22 6M86 54 142 14" stroke={television.aerial} strokeWidth={3} strokeLinecap="round" />
      <Circle cx={22} cy={6} r={5} fill={c.titleMark} />
      <Circle cx={142} cy={14} r={5} fill={c.titleMark} />
      <Path d="M54 60a26 16 0 0 1 52 0z" fill={television.dialDark} />
    </Svg>
  );
}

/** The tube with nothing on it. */
function Glass({ width, height }: { width: number; height: number }) {
  const id = useSvgId('glass');
  return (
    <Svg pointerEvents="none" width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id={id} cx="0.5" cy="0.4" r="0.75">
          <Stop offset="0" stopColor={television.glassLit} />
          <Stop offset="1" stopColor={television.glass} />
        </RadialGradient>
      </Defs>
      <Rect width={width} height={height} fill={`url(#${id})`} />
    </Svg>
  );
}

function Speaker() {
  return (
    <View pointerEvents="none" style={{ flex: 1, height: 72, minWidth: 0, borderRadius: 8, overflow: 'hidden', flexDirection: 'row', gap: 6 }}>
      {Array.from({ length: 40 }, (_, i) => (
        <View key={i} style={{ width: 5, height: 72, backgroundColor: television.dialDark, opacity: 0.45 }} />
      ))}
    </View>
  );
}

/** Under the picture: the speaker, the time and the switch, and the dial. */
function Panel({ tv, top }: { tv: Tv; top: number }) {
  const c = useColors();
  const { on, t, length } = tv;
  return (
    <View style={{ position: 'absolute', left: space.lg, right: space.lg, top, height: PANEL - 8, flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      <Speaker />
      <View style={{ width: 104, gap: space.xs, alignItems: 'flex-start' }}>
        <View accessible accessibilityLabel={`${formatClock(t)}${length ? ` of ${formatClock(length)}` : ''}`}>
          <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: font.condensed, fontSize: size.title, lineHeight: 28, color: c.onMachine, fontVariant: ['tabular-nums'] }}>
            {formatClock(t)}
          </Text>
          <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={{ fontFamily: font.semi, fontSize: size.tiny, lineHeight: 16, color: c.onMachine, fontVariant: ['tabular-nums'] }}>
            {length ? `${formatClock(Math.max(0, length - t))} left` : '\u00A0'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="switch"
          accessibilityLabel="TV"
          accessibilityState={{ checked: on }}
          aria-checked={on}
          hitSlop={6}
          onPress={() => {
            tap();
            tv.toggle();
          }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 36, paddingLeft: 11, paddingRight: 14, borderRadius: 18, backgroundColor: television.dialDark, opacity: pressed ? 0.8 : 1 })}
        >
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: on ? television.lamp : television.lampOff, boxShadow: on ? `0 0 8px 2px ${television.lamp}` : undefined }} />
          <Text maxFontSizeMultiplier={1.2} style={{ fontFamily: font.semi, fontSize: size.small, color: television.tick }}>
            {on ? 'Turn off' : 'Turn on'}
          </Text>
        </Pressable>
      </View>
      <Dial tv={tv} />
    </View>
  );
}

/** One turn is a minute. */
function Dial({ tv }: { tv: Tv }) {
  const { box, gesture } = useTurning({ middles: [{ x: DIAL / 2, y: DIAL / 2 }], onStart: tv.grab, onTurn: tv.turn, onEnd: tv.letGo });
  const round = useAnimatedStyle(() => ({ transform: [{ rotate: `${tv.dial.value}rad` }] }));
  const onKeyDown = (e: { nativeEvent: { key?: string }; preventDefault: () => void }) => {
    const by = { ArrowRight: STEP, ArrowUp: STEP, ArrowLeft: -STEP, ArrowDown: -STEP }[e.nativeEvent.key ?? ''];
    if (!by) return;
    e.preventDefault();
    tv.skip(by);
  };
  return (
    <GestureHandlerRootView style={{ width: DIAL, height: DIAL }}>
      <GestureDetector gesture={gesture}>
        <View
          ref={box}
          collapsable={false}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Dial"
          accessibilityHint="Moves through the video"
          aria-valuetext={`${formatClock(tv.t)}${tv.length ? ` of ${formatClock(tv.length)}` : ''}`}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => tv.skip(e.nativeEvent.actionName === 'increment' ? STEP : -STEP)}
          tabIndex={0}
          onKeyDown={onKeyDown}
          style={{ width: DIAL, height: DIAL, borderRadius: DIAL / 2 }}
        >
          <Svg width={DIAL} height={DIAL} viewBox="0 0 98 98" style={StyleSheet.absoluteFill}>
            <Circle cx={49} cy={49} r={48} fill={television.dialDark} />
            {Array.from({ length: 12 }, (_, i) => (
              <Circle key={i} cx={49} cy={7} r={i % 3 ? 1.6 : 2.6} fill={television.tick} transform={`rotate(${i * 30} 49 49)`} />
            ))}
          </Svg>
          <Animated.View style={[StyleSheet.absoluteFill, round]}>
            <Grip />
          </Animated.View>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

function Grip() {
  const c = useColors();
  return (
    <Svg width={DIAL} height={DIAL} viewBox="0 0 98 98">
      <Circle cx={49} cy={49} r={34} fill={television.dial} stroke={television.dialShade} strokeWidth={3} />
      <Rect x={41} y={17} width={16} height={64} rx={8} fill={television.dialGrip} />
      <Rect x={46.5} y={20} width={5} height={18} rx={2.5} fill={c.artistMark} stroke={television.dialDark} strokeWidth={0.5} />
    </Svg>
  );
}

/** The room the TV is in: the lights go down while it's on, and its light spills onto the wall. YouTube's picture can't be read, so the light is the color of the video's thumbnail. Pass it to `Page` as its backdrop. */
export function Room({ lights, top, middle, width }: { lights: SharedValue<number>; top: number; /** The set's middle, from the page's. */ middle: number; width: number }) {
  const c = useColors();
  const id = useSvgId('spill');
  const down = useAnimatedStyle(() => ({ opacity: (1 - lights.value) * 0.6 }));
  const spill = useAnimatedStyle(() => ({ opacity: (1 - lights.value) * 0.6 }));
  const across = width * 1.7;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, overflow: 'hidden' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: television.dim }, down]} />
      <Animated.View style={[{ position: 'absolute', left: '50%', marginLeft: middle - across / 2, top: top - across * 0.28, width: across, height: across }, spill]}>
        <Svg width={across} height={across}>
          <Defs>
            <RadialGradient id={id} cx="0.5" cy="0.5" r="0.5">
              <Stop offset="0.2" stopColor={c.titleMark} stopOpacity={0.8} />
              <Stop offset="1" stopColor={c.titleMark} stopOpacity={0} />
            </RadialGradient>
          </Defs>
          <Rect width={across} height={across} fill={`url(#${id})`} />
        </Svg>
      </Animated.View>
    </View>
  );
}
