/** All, For you, From you: words in a row, the one that's on marked with the highlighter. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Highlight } from '../ui/Highlight';
import { T, tap } from '../ui/kit';
import { markPad } from '../ui/marks';
import { font, size, space, useColors } from '../ui/theme';

export type ShelfTab = 'all' | 'received' | 'sent';
const TABS: { value: ShelfTab; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'received', label: 'For you' },
  { value: 'sent', label: 'From you' },
];

/** `action` sits at the end of the row. */
export function ShelfTabs({ value, onChange, action }: { value: ShelfTab; onChange: (tab: ShelfTab) => void; action: React.ReactNode }) {
  const c = useColors();
  const pad = markPad(size.track);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: space.sm, marginLeft: -pad }}>
        {TABS.map((t) => (
          <Pressable
            key={t.value}
            accessibilityRole="tab"
            aria-selected={t.value === value}
            onPress={() => {
              tap();
              onChange(t.value);
            }}
            style={({ pressed }) => ({ height: 52, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
          >
            {/* The same room around the word either way, so nothing moves when another is picked. */}
            {t.value === value ? (
              <Highlight kind="title" size={size.track} face={font.note}>
                {t.label}
              </Highlight>
            ) : (
              <T v="track" soft style={{ paddingHorizontal: pad }}>
                {t.label}
              </T>
            )}
          </Pressable>
        ))}
      </View>
      {action}
    </View>
  );
}
