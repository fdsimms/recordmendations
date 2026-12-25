/** A progress bar to drag along, or tap, to move to a place in it, with the time at each end. */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { formatClock, secondsAt } from '../../shared/embed';
import { T } from './kit';
import { space, useColors } from './theme';

const KNOB = 16;
/** What VoiceOver's swipe up or down moves by. */
const STEP = 15;

export function Scrubber({ position, duration, onSeek, inline }: { position: number; duration: number; onSeek: (seconds: number) => void; /** The times beside the bar rather than under it. */ inline?: boolean }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const [dragging, setDragging] = useState(false);
  /** Where the finger is, or was just let go: shown until the player has got there, so the bar doesn't jump back first. */
  const [held, setHeld] = useState<number | null>(null);
  const arrived = held !== null && Math.abs(position - held) < 1.5;
  useEffect(() => {
    if (held === null || dragging) return;
    if (arrived) return setHeld(null);
    const timer = setTimeout(() => setHeld(null), 1500);
    return () => clearTimeout(timer);
  }, [held, dragging, arrived]);
  // Another song: what was held belongs to the last one.
  useEffect(() => setHeld(null), [duration]);

  const shown = held ?? position;
  const fraction = duration > 0 ? Math.min(1, shown / duration) : 0;
  const ready = width > 0 && duration > 0;
  const seek = (seconds: number) => {
    setHeld(seconds);
    onSeek(seconds);
  };
  // Sideways only, so a finger going up or down still scrolls the page.
  const drag = Gesture.Pan()
    .enabled(ready)
    .runOnJS(true)
    .activeOffsetX([-4, 4])
    .failOffsetY([-10, 10])
    .onStart((e) => {
      setDragging(true);
      setHeld(secondsAt(e.x, width, duration));
    })
    .onUpdate((e) => setHeld(secondsAt(e.x, width, duration)))
    .onEnd((e, success) => {
      if (success) seek(secondsAt(e.x, width, duration));
      else setHeld(null);
    })
    .onFinalize(() => setDragging(false));
  const press = Gesture.Tap()
    .enabled(ready)
    .runOnJS(true)
    .onEnd((e, success) => {
      if (success) seek(secondsAt(e.x, width, duration));
    });

  const bar = (
    <GestureHandlerRootView style={{ flex: inline ? 1 : undefined }}>
      <GestureDetector gesture={Gesture.Race(drag, press)} touchAction="pan-y">
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Position"
          accessibilityValue={{ text: `${formatClock(shown)} of ${formatClock(duration)}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => {
            if (duration > 0) seek(Math.min(duration, Math.max(0, shown + (e.nativeEvent.actionName === 'increment' ? STEP : -STEP))));
          }}
          onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
          // A tall touch target around a thin bar.
          style={{ height: 28, justifyContent: 'center' }}
        >
          {/* Nothing inside takes the touch, so where it lands is always measured from the bar's left end. */}
          <View pointerEvents="none" style={{ height: 6, borderRadius: 3, backgroundColor: c.border }}>
            <View style={{ width: `${fraction * 100}%`, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
            {dragging ? <View style={{ position: 'absolute', left: fraction * width - KNOB / 2, top: (6 - KNOB) / 2, width: KNOB, height: KNOB, borderRadius: KNOB / 2, backgroundColor: c.accent }} /> : null}
          </View>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
  if (inline) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <T v="small" soft style={{ fontVariant: ['tabular-nums'] }}>
          {formatClock(shown)}
        </T>
        {bar}
        <T v="small" soft style={{ fontVariant: ['tabular-nums'] }}>
          {duration > 0 ? formatClock(duration) : ''}
        </T>
      </View>
    );
  }
  return (
    <View style={{ gap: space.xs }}>
      {bar}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T v="small" soft>
          {formatClock(shown)}
        </T>
        <T v="small" soft>
          {duration > 0 ? `-${formatClock(duration - shown)}` : ''}
        </T>
      </View>
    </View>
  );
}
