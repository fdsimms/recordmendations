/**
 * What the playing track's row in the track list adds under itself: where it is and the controls
 * (Rec.tsx's Tracklist, driven by useAlbumPlayback), plus the bars that stand in for its number
 * while it plays.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Pressable, View } from 'react-native';
import type { AlbumPlayback } from '../lib/albumPlayback';
import { seekAppleMusic } from '../lib/appleMusic';
import { Icon } from './Icon';
import { IconButton, Row, tap } from './kit';
import { Scrubber } from './Scrubber';
import { radius, space, useColors } from './theme';

/** Three bars that bounce while the track plays (the row only shows it then). Still for anyone with reduced motion on. */
const BAR_LOOPS = [
  { low: 6, high: 14, duration: 420 },
  { low: 4, high: 16, duration: 560 },
  { low: 8, high: 12, duration: 480 },
];

export function PlayingBars({ color }: { color: string }) {
  const heights = useRef(BAR_LOOPS.map((b) => new Animated.Value(b.low + (b.high - b.low) / 2))).current;
  const [still, setStill] = useState(false);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setStill);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (still) return;
    const loops = heights.map((h, i) => {
      const { low, high, duration } = BAR_LOOPS[i];
      return Animated.loop(
        Animated.sequence([
          Animated.timing(h, { toValue: high, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
          Animated.timing(h, { toValue: low, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: false }),
        ]),
      );
    });
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [heights, still]);

  return (
    <View
      style={{ width: 16, height: 16, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', paddingHorizontal: 2 }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {heights.map((h, i) => (
        <Animated.View key={i} style={{ width: 3, height: h, borderRadius: 1, backgroundColor: color }} />
      ))}
    </View>
  );
}

export function AlbumTrackControls({ playback }: { playback: AlbumPlayback }) {
  const c = useColors();
  const p = playback.current;
  if (!p) return null;
  return (
    <View style={{ gap: space.sm, paddingBottom: space.md }}>
      <Scrubber position={p.position} duration={p.duration} onSeek={seekAppleMusic} />
      <Row gap={space.xl} style={{ justifyContent: 'center' }}>
        <IconButton icon="skipPrevious" filled size={26} label="Previous track" onPress={() => playback.skip(-1)} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={p.playing ? 'Pause' : 'Play'}
          onPress={() => {
            tap();
            playback.toggle();
          }}
          style={({ pressed }) => ({ width: 52, height: 52, borderRadius: radius.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
        >
          <Icon name={p.playing ? 'pause' : 'play'} size={22} color={c.onPrimary} fill={c.onPrimary} />
        </Pressable>
        <IconButton icon="skipNext" filled size={26} label="Next track" onPress={() => playback.skip(1)} />
      </Row>
    </View>
  );
}
