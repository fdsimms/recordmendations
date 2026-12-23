/** Who an album came from, as the first thing on its page, and the tracks they love most. */
import { router } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';
import { trackKey, type Person, type RecDetail, type Track } from '../../shared/types';
import { duration } from './Album';
import { Icon } from './Icon';
import { Avatar, Row, T } from './kit';
import { radius, space, useColors } from './theme';

/** The sender's avatar and name with what they did, opening their profile. */
export function SenderChip({ rec, meId }: { rec: Pick<RecDetail, 'from' | 'to' | 'club' | 'groupName'>; meId: string }) {
  const c = useColors();
  const own = rec.from.id === meId;
  const what = rec.club
    ? `picked this for ${rec.groupName}`
    : rec.to
      ? `picked this for ${rec.to.id === meId ? 'you' : rec.to.name}`
      : `picked this for everyone in ${rec.groupName}`;
  return (
    <Pressable
      onPress={() => router.push(`/person/${rec.from.id}`)}
      accessibilityRole="button"
      accessibilityLabel={`${own ? 'You' : rec.from.name} ${what}. Open profile.`}
      style={{ flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, backgroundColor: c.surfaceOverArt, padding: 6, paddingRight: space.lg }}
    >
      <Avatar name={rec.from.name} look={rec.from.avatar} size={40} />
      <View style={{ flexShrink: 1 }}>
        <T v="heading" numberOfLines={1}>
          {own ? 'You' : rec.from.name}
        </T>
        <T v="small" soft numberOfLines={2}>
          {what}
        </T>
      </View>
    </Pressable>
  );
}

const MARK = 22;

/** On a track in the full list: the sender's picture with a heart, since `FavoriteTracks` already says it in words further up. */
export function FavoriteMark({ from }: { from: Person }) {
  const c = useColors();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${from.name}'s favorite`} style={{ width: MARK + 4, height: MARK }}>
      <Avatar name={from.name} look={from.avatar} size={MARK} />
      <View style={{ position: 'absolute', right: -2, bottom: -3 }}>
        <Icon name="heart" size={13} color={c.surface} fill={c.accent} strokeWidth={2.4} />
      </View>
    </View>
  );
}

/** The tracks the sender checked off, so you see them before pressing play. */
export function FavoriteTracks({ name, tracks, keys, lines }: { name: string; tracks: Track[]; keys: string[]; lines: Record<string, string> }) {
  const c = useColors();
  const picked = tracks.filter((t) => keys.includes(trackKey(t)));
  if (picked.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <T level={2} v="label">{name}'s favorites</T>
      {picked.map((t) => (
        <Row key={trackKey(t)} style={{ paddingVertical: space.sm, borderTopWidth: 1, borderTopColor: c.border }}>
          <T color={c.accent}>♥</T>
          <View style={{ flex: 1 }}>
            <T>{t.title}</T>
            {lines[trackKey(t)] ? (
              <T v="small" soft>
                "{lines[trackKey(t)]}"
              </T>
            ) : null}
          </View>
          <T v="small" soft>
            {duration(t.ms)}
          </T>
        </Row>
      ))}
    </View>
  );
}
