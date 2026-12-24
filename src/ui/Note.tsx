/** Who picked an album, and what they said about it. */
import React from 'react';
import { Pressable, View } from 'react-native';
import type { Person } from '../../shared/types';
import { Avatar, T } from './kit';
import { font, radius, space, useColors } from './theme';

/** How far in the bubble's point is: under the middle of their picture. */
const POINT = 10;

/**
 * Who picked it, then what they said, in a speech bubble coming from them: without one a note reads as a
 * line about the album. `meaning` is what it means to them, under the note or in its place. With
 * neither it's only who picked it.
 */
export function Said({ note, meaning, ...by }: { note: string; meaning: string } & React.ComponentProps<typeof Byline>) {
  const c = useColors();
  const size = by.lines?.length ? 36 : 28;
  if (!note && !meaning) return <Byline {...by} />;
  return (
    <View style={{ gap: space.md, alignItems: 'flex-start' }}>
      <Byline {...by} />
      <View style={{ backgroundColor: c.fill, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm }}>
        <View style={{ position: 'absolute', left: size / 2 - POINT / 2, top: -POINT / 2, width: POINT, height: POINT, backgroundColor: c.fill, transform: [{ rotate: '45deg' }] }} />
        <T v="note" selectable>
          {note || meaning}
        </T>
        {note && meaning ? (
          <T soft selectable>
            {meaning}
          </T>
        ) : null}
      </View>
    </View>
  );
}

/** A person's circle and name, with a line or two under it. Opens their profile given `onPress`. */
function Byline({ who, name = who.name, lines = [], onPress, label }: { who: Person; name?: string; lines?: string[]; onPress?: () => void; label?: string }) {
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
