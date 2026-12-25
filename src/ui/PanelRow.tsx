/** One thing to do in the panel beside a pick's record (PlayRow.tsx): its words, and an icon at the end for where it goes. All of it is the button. */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Icon, type IconName } from './Icon';
import { T } from './kit';
import { font, space, useColors } from './theme';

/** The least a row takes, so the ones beside a record fill the panel evenly. */
export const PANEL_ROW = 52;

interface Props {
  label: string;
  /** A smaller line under it. */
  hint?: string;
  icon: IconName;
  /** A line above it, for every row but the first. */
  line: boolean;
  /** `link` for one that leaves the app. */
  role: 'button' | 'link';
  onPress: () => void;
  accessibilityLabel?: string;
}

export function PanelRow({ label, hint, icon, line, role, onPress, accessibilityLabel }: Props) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => ({
        flexGrow: 1,
        minHeight: PANEL_ROW,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.sm,
        paddingVertical: space.sm,
        paddingRight: space.lg,
        borderTopWidth: line ? StyleSheet.hairlineWidth : 0,
        borderColor: c.border,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ flex: 1 }}>
        <T style={{ fontFamily: font.semi }}>{label}</T>
        {hint ? (
          <T v="small" soft>
            {hint}
          </T>
        ) : null}
      </View>
      <Icon name={icon} size={18} color={c.inkSoft} />
    </Pressable>
  );
}
