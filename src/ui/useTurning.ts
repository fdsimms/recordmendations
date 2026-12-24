/** Turning something round its middle with a finger: a reel on the tape deck, the dial on the TV. Give the view `box` and wrap it in a GestureDetector with `gesture`. */
import type React from 'react';
import { useRef } from 'react';
import type { View } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { turnBetween } from '../../shared/tape';

interface Pt {
  x: number;
  y: number;
}

export function useTurning({ middles, onStart, onTurn, onEnd }: {
  /** What turns, from the view's corner. The nearest to where the finger lands is the one it goes round. */
  middles: readonly Pt[];
  onStart: () => void;
  /** How much further round, in radians: clockwise is more. */
  onTurn: (radians: number) => void;
  onEnd: () => void;
}) {
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const corner = useRef<Pt | null>(null);
  const round = useRef<{ mid: Pt; angle: number } | null>(null);
  const turning = useRef(false);
  const gesture = Gesture.Pan()
    .minDistance(4)
    .runOnJS(true)
    .onBegin(() => {
      corner.current = null;
      round.current = null;
      box.current?.measureInWindow((x, y) => (corner.current = { x, y }));
    })
    .onStart(() => {
      turning.current = true;
      onStart();
    })
    .onUpdate((e) => {
      if (!corner.current || !turning.current) return;
      const p = { x: e.absoluteX - corner.current.x, y: e.absoluteY - corner.current.y };
      const off = (m: Pt) => Math.hypot(p.x - m.x, p.y - m.y);
      const mid = round.current?.mid ?? middles.reduce((a, b) => (off(a) <= off(b) ? a : b));
      const angle = Math.atan2(p.y - mid.y, p.x - mid.x);
      if (round.current) onTurn(turnBetween(round.current.angle, angle));
      round.current = { mid, angle };
    })
    .onFinalize(() => {
      if (!turning.current) return;
      turning.current = false;
      onEnd();
    });
  return { box, gesture };
}
