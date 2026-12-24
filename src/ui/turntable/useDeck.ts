/**
 * The record player's moving parts. A hand, a button or a song in the list moves the arm, and the
 * music starts when the needle is down; and when the music moves by itself (a song ends, a skip from
 * the lock screen, the side runs out) the arm and the record follow it. shared/turntable.ts decides
 * what follows what, and this carries it out.
 */
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { cancelAnimation, Easing, type SharedValue, useFrameCallback, useSharedValue, withTiming } from 'react-native-reanimated';
import { type Aim, aimAt, angleOf, nextSide, nextStep, REST, type Spot } from '../../../shared/turntable';
import type { DeckSource } from '../../lib/deckSource';
import { thump } from '../../lib/haptics';
import { useReduceMotion } from '../../lib/useReduceMotion';
import { tap } from '../kit';

/** How fast the arm is carried, in radians a second. */
const CARRY = 1.7;
/** The needle going up or down. */
const LIFT_MS = 130;
/** Half of turning the record over. */
const FLIP_MS = 260;
/** 33⅓ turns a minute, in degrees a second, and how fast the platter gets there and stops. */
const SPEED = 200;
const SPIN_UP = 420;
const SPIN_DOWN = 260;
/** The page has slid in by now. */
const OPENED_MS = 450;
/** How long the needle waits for music that never comes. */
const GIVE_UP_MS = 20_000;
/** A reading this soon after a pause can be from before it. */
const STALE_MS = 1200;
/** The music is where it was asked to be when it's this near. */
const ARRIVED = 6;

interface View extends Spot {
  /** The needle is down, or on its way there. */
  on: boolean;
  /** Where the hand holding the arm would set it down. */
  held: Aim | null;
  /** The record is being turned over. */
  turning: boolean;
  /** The last side has played through. */
  ended: boolean;
}

export interface Deck extends View {
  arm: SharedValue<number>;
  /** 1 with the needle up, 0 with it down. */
  lift: SharedValue<number>;
  /** 0 flat, 1 edge on as it's turned over. */
  flip: SharedValue<number>;
  spin: SharedValue<number>;
  toggle: () => void;
  playAt: (t: number) => void;
  turnOver: () => void;
  grab: () => boolean;
  drag: (angle: number) => void;
  drop: () => void;
}

export function useDeck(source: DeckSource, startOnOpen: boolean): Deck {
  const [view, setView] = useState<View>({ side: 0, t: 0, on: false, held: null, turning: false, ended: false });
  const live = useRef(view);
  const src = useRef(source);
  src.current = source;
  const calm = useReduceMotion() === true;

  const arm = useSharedValue(REST);
  const lift = useSharedValue(1);
  const flip = useSharedValue(0);
  const spin = useSharedValue(0);
  const speed = useSharedValue(0);
  const motor = useSharedValue(false);

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** The arm is being carried somewhere, so the music's place can wait until it's there. */
  const carrying = useRef(false);
  /** Where the needle has been asked to play from, until the music is there. */
  const asked = useRef<Spot | null>(null);
  /** The needle is on its way down and the music starts when it lands. */
  const landing = useRef<Spot | null>(null);
  const turn = useRef(0);
  /** Paused while the music was still loading: when it does start, stop it again. */
  const hush = useRef(false);
  const pausedAt = useRef(0);
  /** The arm has been put where the music already was when this opened. */
  const placed = useRef(false);

  const show = (patch: Partial<View>) => {
    live.current = { ...live.current, ...patch };
    setView(live.current);
  };
  const after = (ms: number, then: () => void) => void timers.current.push(setTimeout(then, ms));
  const cancel = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    carrying.current = false;
    asked.current = null;
    landing.current = null;
    turn.current++;
  };
  const raise = () => {
    lift.value = withTiming(1, { duration: LIFT_MS });
  };
  const lower = () => {
    lift.value = withTiming(0, { duration: LIFT_MS });
    after(LIFT_MS, thump);
  };
  const carry = (to: number, then: () => void) => {
    const ms = calm ? 0 : (Math.abs(to - arm.value) / CARRY) * 1000;
    carrying.current = true;
    arm.value = withTiming(to, { duration: ms, easing: Easing.inOut(Easing.quad) });
    after(ms, () => {
      carrying.current = false;
      then();
    });
  };
  const sideNow = () => src.current.sides[live.current.side] ?? src.current.sides[0];

  /** Stops the music, if it's this deck that has it going. */
  const silence = () => {
    hush.current = !!asked.current;
    if (src.current.now?.playing || asked.current) {
      pausedAt.current = Date.now();
      src.current.pause();
    }
  };

  const begin = (spot: Spot) => {
    landing.current = null;
    asked.current = spot;
    hush.current = false;
    const mine = turn.current;
    void src.current.play(spot).then((ok) => {
      if (turn.current !== mine) return;
      if (!ok) goHome();
      // It has said it's playing, but where it is is only read now and then.
      else after(GIVE_UP_MS, () => asked.current && ((asked.current = null), sync()));
    });
  };

  const goHome = (patch: Partial<View> = {}) => {
    cancel();
    show({ on: false, held: null, ...patch });
    raise();
    carry(REST, sync);
  };

  /** Turns the record to that side, with the arm out of the way. */
  const turnTo = (side: number, then: () => void) => {
    cancel();
    show({ turning: true, held: null, ended: false });
    raise();
    carry(REST, () => {
      const ms = calm ? 0 : FLIP_MS;
      flip.value = withTiming(1, { duration: ms, easing: Easing.in(Easing.quad) });
      after(ms + 20, () => {
        show({ side, t: 0 });
        flip.value = withTiming(0, { duration: ms, easing: Easing.out(Easing.quad) });
        after(ms + 20, () => {
          show({ turning: false });
          then();
        });
      });
    });
  };

  /** Lifts the needle, carries it there and sets it down, and the music plays from there. */
  const play = (spot: Spot) => {
    placed.current = true;
    silence();
    if (spot.side !== live.current.side) {
      show({ on: true });
      turnTo(spot.side, () => play(spot));
      return;
    }
    cancel();
    show({ ...spot, on: true, held: null, ended: false });
    raise();
    // A browser only plays what a click just asked for, so there it can't wait for the needle.
    const soon = Platform.OS === 'web';
    if (soon) begin(spot);
    else landing.current = spot;
    carry(angleOf(sideNow(), spot.t), () => {
      lower();
      if (!soon) begin(spot);
      else sync();
    });
  };

  const pause = () => {
    silence();
    cancel();
    show({ on: false });
    raise();
  };

  /** Goes along with the music. */
  function sync() {
    const { now, sides } = src.current;
    const v = live.current;
    if (v.held || v.turning || carrying.current) return;
    if (!placed.current && now?.spot) {
      placed.current = true;
      // It was going, or paused partway through, before this opened: the needle is simply there.
      if (now.playing || now.spot.t > 1) {
        show({ ...now.spot, on: now.playing });
        arm.value = angleOf(sides[now.spot.side], now.spot.t);
        lift.value = now.playing ? 0 : 1;
      }
      return;
    }
    if (asked.current) {
      const there = now?.playing && (!now.spot || (now.spot.side === asked.current.side && Math.abs(now.spot.t - asked.current.t) < ARRIVED));
      if (!there) return;
      asked.current = null;
    }
    if (!v.on && now?.playing) {
      if (hush.current) {
        hush.current = false;
        src.current.pause();
        return;
      }
      const wait = pausedAt.current + STALE_MS - Date.now();
      if (wait > 0) {
        after(wait, sync);
        return;
      }
    }
    const step = nextStep(v, now, sides);
    if (step.do === 'follow') {
      show({ t: step.spot.t });
      arm.value = withTiming(v.on || arm.value > REST ? angleOf(sideNow(), step.spot.t) : REST, { duration: calm ? 0 : 600, easing: Easing.linear });
    } else if (step.do === 'swing') {
      show({ ...step.spot, on: true, ended: false });
      raise();
      carry(angleOf(sideNow(), step.spot.t), () => {
        lower();
        sync();
      });
    } else if (step.do === 'turn') {
      show({ on: true });
      turnTo(step.spot.side, () => {
        const spot = src.current.now?.spot;
        const t = spot?.side === step.spot.side ? spot.t : step.spot.t;
        show({ t });
        carry(angleOf(sideNow(), t), () => {
          lower();
          sync();
        });
      });
    } else if (step.do === 'lift') {
      show({ on: false });
      raise();
    } else if (step.do === 'home') goHome();
    else if (step.do === 'end') goHome({ ended: true, t: 0 });
  }

  // The music's place, as it's read.
  const { now, left, sides } = source;
  useEffect(sync, [now?.playing, now?.spot?.side, now?.spot?.t, now === null, sides]);

  // An episode starts where it was left, once that's known.
  useEffect(() => {
    if (left && left.t > 0 && !placed.current && !src.current.now) show(left);
  }, [left]);

  // Opened by pressing play: the needle goes down once the page is here.
  const started = useRef(false);
  const ready = left !== null;
  useEffect(() => {
    if (!startOnOpen || !ready || started.current) return;
    const t = setTimeout(() => {
      started.current = true;
      if (!live.current.on && !live.current.held && !live.current.turning) play({ side: live.current.side, t: live.current.t });
    }, OPENED_MS);
    return () => clearTimeout(t);
  }, [startOnOpen, ready]);

  // Closing it leaves the music on, and starts what the needle was about to.
  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
      if (landing.current) void src.current.play(landing.current);
    },
    [],
  );

  // ==== The platter ====

  const frame = useFrameCallback((f) => {
    const dt = Math.min(50, f.timeSincePreviousFrame ?? 16) / 1000;
    speed.value = motor.value ? Math.min(SPEED, speed.value + SPIN_UP * dt) : Math.max(0, speed.value - SPIN_DOWN * dt);
    spin.value = (spin.value + speed.value * dt) % 360;
  }, false);
  const spinning = !calm && (view.on || view.turning || !!view.held);
  useEffect(() => {
    motor.value = spinning;
    if (spinning) {
      frame.setActive(true);
      return;
    }
    // Long enough to run down.
    const t = setTimeout(() => frame.setActive(false), (SPEED / SPIN_DOWN) * 1000 + 100);
    return () => clearTimeout(t);
  }, [spinning, frame, motor]);

  // ==== The hand ====

  return {
    ...view,
    arm,
    lift,
    flip,
    spin,
    toggle: () => {
      const v = live.current;
      if (v.turning || v.held) return;
      if (v.on) pause();
      else play(v.ended ? { side: 0, t: 0 } : { side: v.side, t: v.t });
    },
    playAt: (t) => {
      if (!live.current.turning) play({ side: live.current.side, t });
    },
    turnOver: () => {
      const v = live.current;
      if (v.turning || v.held) return;
      placed.current = true;
      const side = nextSide(src.current.sides, v.side);
      silence();
      turnTo(side, () => {
        if (v.on) play({ side, t: 0 });
      });
    },
    grab: () => {
      if (live.current.turning) return false;
      placed.current = true;
      silence();
      cancel();
      cancelAnimation(arm);
      raise();
      tap();
      show({ on: false, ended: false, held: aimAt(sideNow(), arm.value) });
      return true;
    },
    drag: (angle) => {
      const was = live.current.held;
      if (!was) return;
      const aim = aimAt(sideNow(), angle);
      if (aim.caught !== null && aim.caught !== was.caught) tap();
      arm.value = withTiming(aim.angle, { duration: calm ? 0 : 60 });
      live.current = { ...live.current, held: aim };
      // Only what's written about it needs drawing again: the arm moves by itself.
      if (aim.caught !== was.caught || (aim.t === null) !== (was.t === null) || Math.floor(aim.t ?? 0) !== Math.floor(was.t ?? 0)) setView(live.current);
    },
    drop: () => {
      const aim = live.current.held;
      if (!aim) return;
      if (aim.t === null) goHome();
      else play({ side: live.current.side, t: aim.t });
    },
  };
}
