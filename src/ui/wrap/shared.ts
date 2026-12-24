/** What the wrapping paper and the mailer have in common. */
import * as Haptics from 'expo-haptics';
import { type RefObject, useRef } from 'react';
import { Platform } from 'react-native';
import type { Box, Place } from './Flight';
import type { Paper } from './paper';

export interface WrapProps {
  /** Its width and height. */
  size: number;
  /** The sender's paper. */
  paper: Paper;
  /** The cover inside. */
  art: string | null;
  /** The card on it. */
  tag: { to: string; from: string; note: string };
  /** Opens it by itself, for the button and anyone who can't drag. */
  opener: RefObject<(() => void) | null>;
  /** It has come off, and the cover is here in the window. */
  onOpened: (cover: Place) => void;
}

/** The sizes in these drawings are for a sheet this wide. */
export const DRAWN_AT = 326;

export const between = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

let lastRustle = 0;
/** A tick in the hand as it tears, no faster than can be felt. */
export function rustle() {
  if (Platform.OS !== 'ios' || Date.now() - lastRustle < 45) return;
  lastRustle = Date.now();
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
}

export function thump() {
  if (Platform.OS === 'ios') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
}

/** Calls `draw` at most once a frame, however often the finger moves. */
export function useFrames(draw: () => void): () => void {
  const latest = useRef(draw);
  latest.current = draw;
  const waiting = useRef(false);
  return useRef(() => {
    if (waiting.current) return;
    waiting.current = true;
    requestAnimationFrame(() => {
      waiting.current = false;
      latest.current();
    });
  }).current;
}

/** Runs `step` from 0 to 1 over `ms`, then `done`. */
export function overTime(ms: number, step: (t: number) => void, done: () => void) {
  const start = Date.now();
  const next = () => {
    const t = Math.min(1, (Date.now() - start) / ms);
    step(t);
    if (t < 1) requestAnimationFrame(next);
    else done();
  };
  requestAnimationFrame(next);
}

/** Where a view is in the window, right now. */
export const placeOf = (box: RefObject<Box | null>, then: (p: Place) => void) => box.current?.measureInWindow((x, y, width, height) => then({ x, y, width, height }));
