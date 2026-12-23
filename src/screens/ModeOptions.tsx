/**
 * The group's "How picks go out" choice: one card per way, each with its own plain description, so
 * it's clear what picking it means before you pick. (`Choice` pills can't hold a description.)
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { GroupMode } from '../../shared/types';
import { T, tap } from '../ui/kit';
import { picked } from '../ui/picked';
import { font, radius, space, useColors } from '../ui/theme';

export const MODE_TITLE: Record<GroupMode, string> = {
  each: 'Everyone gets their own',
  club: 'Everyone gets the same',
};

export const MODE_HINT: Record<GroupMode, string> = {
  each: 'Each person gets a different album, picked for them by someone else in the club. Best for two people.',
  club: "Everyone gets the same album on the same day and talks about it together. Members take turns picking. Ratings and notes stay hidden until you've added yours.",
};

const MODES: GroupMode[] = ['each', 'club'];

export function ModeOptions({ value, onChange }: { value: GroupMode; onChange: (mode: GroupMode) => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm }}>
      {MODES.map((mode) => {
        const on = mode === value;
        return (
          <Pressable
            key={mode}
            accessibilityRole="radio"
            {...picked(on)}
            onPress={() => {
              tap();
              onChange(mode);
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'flex-start',
              gap: space.md,
              padding: space.lg,
              borderRadius: radius.md,
              borderWidth: on ? 1.5 : StyleSheet.hairlineWidth,
              borderColor: on ? c.primary : c.border,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <View
              style={{
                width: 22,
                height: 22,
                marginTop: 1,
                borderRadius: 11,
                borderWidth: on ? 6 : 1.5,
                borderColor: on ? c.primary : c.inkSoft,
              }}
            />
            <View style={{ flex: 1, gap: 4 }}>
              <T style={{ fontFamily: font.semi }}>{MODE_TITLE[mode]}</T>
              <T v="small" soft>
                {MODE_HINT[mode]}
              </T>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}
