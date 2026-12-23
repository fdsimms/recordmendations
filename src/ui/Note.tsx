/** What the person who picked an album said about it, and who they are. */
import React from 'react';
import { Pressable, View } from 'react-native';
import type { Person } from '../../shared/types';
import { Avatar, T } from './kit';
import { font, space } from './theme';

/** Their note, large, then what it means to them. With only the second, that takes the note's place. */
export function Note({ note, meaning }: { note: string; meaning: string }) {
  if (!note && !meaning) return null;
  return (
    <View style={{ gap: space.sm }}>
      <T v="note" selectable>
        {note || meaning}
      </T>
      {note && meaning ? (
        <T soft selectable>
          {meaning}
        </T>
      ) : null}
    </View>
  );
}

/** A person's circle and name, with a line or two under it. Opens their profile given `onPress`. */
export function Byline({ who, name = who.name, lines = [], onPress, label }: { who: Person; name?: string; lines?: string[]; onPress?: () => void; label?: string }) {
  const inside = (
    <>
      <Avatar name={who.name} look={who.avatar} size={lines.length ? 36 : 28} />
      <View style={{ flexShrink: 1 }}>
        <T style={{ fontFamily: font.semi }} numberOfLines={1}>
          {name}
        </T>
        {lines.map((l) => (
          <T key={l} v="small" soft>
            {l}
          </T>
        ))}
      </View>
    </>
  );
  const row = { flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, flexShrink: 1 } as const;
  if (!onPress) return <View style={row}>{inside}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [row, { minHeight: 44, opacity: pressed ? 0.7 : 1 }]}>
      {inside}
    </Pressable>
  );
}
