import React from 'react';
import { View } from 'react-native';
import { Avatar, T } from '../ui/kit';
import { font, useColors } from '../ui/theme';
import type { AvatarLook } from '../../shared/avatar';

/** A person's circle: filled in their color, or dashed when there's nothing from them (yet). */
export function PersonDot({ name, look, size = 20, dashed }: { name: string | null; look?: AvatarLook; size?: number; dashed?: boolean }) {
  const c = useColors();
  if (!dashed && name) return <Avatar name={name} look={look} size={size} />;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
      {name ? <T v="small" soft style={{ fontSize: size * 0.45, lineHeight: size * 0.6, fontFamily: font.display }}>{name.slice(0, 1).toUpperCase()}</T> : null}
    </View>
  );
}
