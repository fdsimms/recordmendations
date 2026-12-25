/** The round button that plays or pauses what's on, in the bar and at the top of Up next. It spins while that's on its way. With no `onPress` there's nothing to do yet but wait. */
import React from 'react';
import { ActivityIndicator, Pressable } from 'react-native';
import { Icon } from './Icon';
import { tap } from './kit';
import { radius, useColors } from './theme';

export function RoundPlay({ playing, waiting, onPress }: { playing: boolean; waiting?: boolean; onPress?: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={playing ? 'Pause' : 'Play'}
      aria-busy={!!waiting}
      disabled={!onPress}
      onPress={() => {
        tap();
        onPress?.();
      }}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
    >
      {waiting ? <ActivityIndicator size="small" color={c.onPrimary} /> : <Icon name={playing ? 'pause' : 'play'} size={18} color={c.onPrimary} fill={c.onPrimary} />}
    </Pressable>
  );
}
