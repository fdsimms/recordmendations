/**
 * What leaves the wrapping: scraps of paper that fall off the screen, and the cover on its way to its
 * place at the top of the album's page. Drawn over everything (`FlightHost`, in the root layout),
 * because by then the wrapping they came from is gone.
 */
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useReduceMotion } from '../../lib/useReduceMotion';
import { useColors } from '../theme';

/** A view that can say where it is. */
export type Box = React.ComponentRef<typeof View>;

/** Where something is in the window. */
export interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A piece thrown from a point in the window: speeds in points a second, turns in radians. */
export interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  angle?: number;
  spin?: number;
  /** How far it has already turned over, and how fast it goes on turning. */
  flip?: number;
  flipping?: number;
  front: React.ReactNode;
  back: React.ReactNode;
}

const GRAVITY = 1300;
const FALL = 1.5;
/** How many may be in the air at once, so tearing fast doesn't slow the tearing. */
const MOST = 60;
/** How long a cover waits for its page to say where it goes, before giving up. */
const PATIENCE = 900;
const TRIP = 560;

interface Trip {
  id: number;
  uri: string;
  from: Place;
}

let throwIn: ((bits: Bit[]) => void) | null = null;
let takeOff: ((t: Trip) => void) | null = null;
let landAt: ((p: Place) => void) | null = null;
/** The cover in the air, by its album's `artworkUrl`. */
let flying: string | null = null;
/** The pages waiting for it. */
const landed = new Set<() => void>();
let nextId = 1;

function touchDown() {
  flying = null;
  landed.forEach((tell) => tell());
}

export const throwBits = (bits: Bit[]) => throwIn?.(bits);

/** Sends a cover from here to wherever the page showing it says it goes (`useCoverFlight`). `artworkUrl` is the album's own, and `uri` the size of it that's already loaded. */
export function flyCover(artworkUrl: string, uri: string, from: Place) {
  if (!takeOff) return;
  flying = artworkUrl;
  takeOff({ id: nextId++, uri, from });
}

/** Given to the cover at the top of a page: when that cover is in the air, this is where it lands. True until it has, so the page can keep its own copy out of sight. */
export function useCoverFlight(box: RefObject<Box | null>, artworkUrl: string | null): boolean {
  const [coming, setComing] = useState(() => !!artworkUrl && flying === artworkUrl);
  useEffect(() => {
    if (!artworkUrl || flying !== artworkUrl) {
      setComing(false);
      return;
    }
    const here = () => setComing(false);
    landed.add(here);
    // A frame or two for the page to settle where it will stay.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => box.current?.measureInWindow((x, y, width, height) => width > 0 && landAt?.({ x, y, width, height })));
    });
    return () => {
      cancelAnimationFrame(frame);
      landed.delete(here);
    };
  }, [box, artworkUrl]);
  return coming;
}

export function FlightHost() {
  const [bits, setBits] = useState<(Bit & { id: number })[]>([]);
  const [trip, setTrip] = useState<Trip | null>(null);
  const still = useReduceMotion();
  useEffect(() => {
    throwIn = (more) => !still && setBits((now) => [...now, ...more.slice(0, Math.max(0, MOST - now.length)).map((b) => ({ ...b, id: nextId++ }))]);
    takeOff = setTrip;
    return () => {
      throwIn = null;
      takeOff = null;
    };
  }, [still]);
  if (!bits.length && !trip) return null;
  return (
    <View pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {trip ? <FlyingCover key={trip.id} trip={trip} onDone={() => setTrip((t) => (t?.id === trip.id ? null : t))} /> : null}
      {bits.map((b) => (
        <FallingBit key={b.id} bit={b} onGone={() => setBits((now) => now.filter((x) => x.id !== b.id))} />
      ))}
    </View>
  );
}

function FallingBit({ bit, onGone }: { bit: Bit; onGone: () => void }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(FALL, { duration: FALL * 1000, easing: Easing.linear }, (done) => {
      if (done) runOnJS(onGone)();
    });
    return () => cancelAnimation(t);
  }, []);
  const { x, y, vx, vy, width, height, angle = 0, spin = 0, flip = 0, flipping = 0 } = bit;
  const moving = useAnimatedStyle(() => {
    const s = t.value;
    const turned = Math.cos(flip + flipping * s);
    return {
      transform: [{ translateX: x - width / 2 + vx * s * (1 - 0.2 * s) }, { translateY: y - height / 2 + vy * s + (GRAVITY * s * s) / 2 }, { rotate: `${angle + spin * s}rad` }, { scaleY: Math.max(0.08, Math.abs(turned)) }],
    };
  });
  const front = useAnimatedStyle(() => ({ opacity: Math.cos(flip + flipping * t.value) > 0 ? 1 : 0 }));
  const back = useAnimatedStyle(() => ({ opacity: Math.cos(flip + flipping * t.value) > 0 ? 0 : 1 }));
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width, height }, moving]}>
      <Animated.View style={[StyleSheet.absoluteFill, front]}>{bit.front}</Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, back]}>{bit.back}</Animated.View>
    </Animated.View>
  );
}

function FlyingCover({ trip, onDone }: { trip: Trip; onDone: () => void }) {
  const c = useColors();
  const { from } = trip;
  const x = useSharedValue(from.x);
  const y = useSharedValue(from.y);
  const width = useSharedValue(from.width);
  const height = useSharedValue(from.height);
  const opacity = useSharedValue(1);
  const going = useRef(false);
  useEffect(() => {
    landAt = (to) => {
      if (going.current) return;
      going.current = true;
      const go = { duration: TRIP, easing: Easing.out(Easing.back(1.1)) };
      x.value = withTiming(to.x, go);
      y.value = withTiming(to.y, go);
      width.value = withTiming(to.width, go);
      height.value = withTiming(to.height, go, (done) => {
        if (done) runOnJS(touchDown)();
      });
      // The page shows its own copy then: a short fade hides the change from one to the other, and brings in the title over its edge.
      opacity.value = withDelay(TRIP + 50, withTiming(0, { duration: 160 }, (done) => {
        if (done) runOnJS(onDone)();
      }));
    };
    const giveUp = setTimeout(() => {
      if (going.current) return;
      touchDown();
      opacity.value = withTiming(0, { duration: 200 }, (done) => {
        if (done) runOnJS(onDone)();
      });
    }, PATIENCE);
    return () => {
      clearTimeout(giveUp);
      landAt = null;
      touchDown();
    };
  }, []);
  const style = useAnimatedStyle(() => ({ opacity: opacity.value, width: width.value, height: height.value, transform: [{ translateX: x.value }, { translateY: y.value }] }));
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, overflow: 'hidden', backgroundColor: c.fill }, style]}>
      <Image source={{ uri: trip.uri }} style={StyleSheet.absoluteFill} contentFit="cover" accessibilityIgnoresInvertColors />
    </Animated.View>
  );
}
