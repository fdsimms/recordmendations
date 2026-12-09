/** A progress bar you can tap to jump to a place in it, with the time at each end. */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { formatClock } from '../../shared/embed';
import { T } from './kit';
import { space, useColors } from './theme';

export function Scrubber({ position, duration, onSeek }: { position: number; duration: number; onSeek: (seconds: number) => void }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const fraction = duration > 0 ? Math.min(1, position / duration) : 0;
  return (
    <View style={{ gap: space.xs }}>
      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel="Position"
        accessibilityValue={{ text: `${formatClock(position)} of ${formatClock(duration)}` }}
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        onPress={(e) => {
          if (width > 0 && duration > 0) onSeek((e.nativeEvent.locationX / width) * duration);
        }}
        // A tall tap target around a thin bar.
        style={{ height: 28, justifyContent: 'center' }}
      >
        <View style={{ height: 6, borderRadius: 3, backgroundColor: c.border }}>
          <View style={{ width: `${fraction * 100}%`, height: 6, borderRadius: 3, backgroundColor: c.accent }} />
        </View>
      </Pressable>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <T v="small" soft>
          {formatClock(position)}
        </T>
        <T v="small" soft>
          {duration > 0 ? `-${formatClock(duration - position)}` : ''}
        </T>
      </View>
    </View>
  );
}
