import React from 'react';
import { View } from 'react-native';
import { Icon } from './Icon';
import { T, tap } from './kit';
import { font, space, useColors } from './theme';
import { reach, Touch } from './Touch';

/** An empty box, or a filled one with a check. The row it's in is what gets tapped. */
export function CheckBox({ on, size = 22 }: { on: boolean; size?: number }) {
  const c = useColors();
  return (
    <View style={{ width: size, height: size, borderRadius: 6, borderWidth: 1.5, borderColor: on ? c.accent : c.inkFaint, backgroundColor: on ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      {on ? <Icon name="check" size={size * 0.64} color={c.surface} strokeWidth={3} /> : null}
    </View>
  );
}

/** Marks an album as listened to. The check shows only once it's done, so the two don't differ by color alone. */
export function ListenedToggle({ on, label, small, onPress }: { on: boolean; label: string; small?: boolean; onPress: () => void }) {
  const c = useColors();
  return (
    <Touch
      hitSlop={reach(TOGGLE_WIDTH, small ? 20 : 23)}
      onPress={() => {
        tap();
        onPress();
      }}
      accessibilityRole="checkbox"
      aria-checked={on}
      style={{ flexDirection: 'row', alignItems: 'center', gap: small ? 6 : space.sm, alignSelf: small ? 'center' : 'flex-start' }}
    >
      <CheckBox on={on} size={small ? 18 : 20} />
      <T v={small ? 'small' : 'body'} color={on ? c.accent : c.inkSoft} style={{ fontFamily: font.semi }}>
        {on ? 'Listened' : label}
      </T>
    </Touch>
  );
}

/** Wide enough to tap already (a box and a word), so it only needs to be taller. */
const TOGGLE_WIDTH = 80;
