/** Opening a page part of the way down: a link names a spot (`recPath`), and the page opens there. */
import React, { useMemo, useRef } from 'react';
import { type ScrollView, View } from 'react-native';
import { space } from './theme';

/** How long the page keeps the spot in place while what's above it is still settling (a player finding out how it will play). */
const SETTLE_MS = 1500;

export interface Landing {
  at: string | undefined;
  scroll: React.RefObject<React.ComponentRef<typeof ScrollView> | null>;
  spot: React.RefObject<React.ComponentRef<typeof View> | null>;
  /** The page's content changed size, which includes appearing for the first time. */
  settle: () => void;
  /** The person took over, so the page stays where they put it. */
  release: () => void;
}

/** Give the result to `Screen` as `landing`, and wrap each place a link can name in a `Spot`. `under` is the height of a bar that floats over the page's top (`PageBar`). */
export function useLanding(at: string | undefined, under = 0): Landing {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const spot = useRef<React.ComponentRef<typeof View>>(null);
  const until = useRef<number | null>(null);
  return useMemo(
    () => ({
      at,
      scroll,
      spot,
      settle: () => {
        const content = scroll.current?.getInnerViewRef();
        if (!spot.current || !content) return;
        until.current ??= Date.now() + SETTLE_MS;
        if (Date.now() > until.current) return;
        spot.current.measureLayout(content, (_x, y) => scroll.current?.scrollTo({ y: Math.max(0, y - space.lg - under), animated: false }));
      },
      release: () => {
        until.current = 0;
      },
    }),
    [at, under],
  );
}

/** One place on the page a link can open at. It only adds a view when it's where this visit is going. */
export function Spot({ landing, name, children }: { landing: Landing; name: string; children: React.ReactNode }) {
  if (landing.at !== name) return children;
  return (
    <View ref={landing.spot} collapsable={false}>
      {children}
    </View>
  );
}
