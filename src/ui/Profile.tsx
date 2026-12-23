/** The pieces profile pages and a group's page are built from: number tiles, a grid of picks, and chips. */
import { router } from 'expo-router';
import React from 'react';
import { Pressable, View } from 'react-native';
import type { ProfilePick } from '../../shared/types';
import { AlbumArt } from './AlbumArt';
import { Average } from './Average';
import { T } from './kit';
import { font, radius, space, useColors } from './theme';

const ART = 100;

/** A count, or an average rating, which gets its star. */
export type ProfileStat = { label: string } & ({ value: string } | { average: number });

/** Big numbers with a short label under each, side by side. */
export function StatRow({ stats }: { stats: ProfileStat[] }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      {stats.map((s) => (
        <View key={s.label} style={{ flex: 1, gap: 2, alignItems: 'center', paddingVertical: space.lg, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
          {'average' in s ? <Average big value={s.average} /> : <T v="title">{s.value}</T>}
          <T v="small" soft center>
            {s.label}
          </T>
        </View>
      ))}
    </View>
  );
}

/** Covers three across, each opening its album. A rating average sits under the ones that have one. */
export function PickGrid({ picks, showGroup }: { picks: ProfilePick[]; showGroup?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {picks.map((p) => (
        <Pressable
          key={p.recId}
          onPress={() => router.push(`/rec/${p.recId}`)}
          accessibilityRole="button"
          accessibilityLabel={`${p.album.title} by ${p.album.artist}${p.average === null ? '' : `, average rating ${p.average.toFixed(1)}`}`}
          style={{ width: ART, gap: 4 }}
        >
          <AlbumArt uri={p.album.artworkUrl} size={ART} wide={p.album.kind === 'video'} />
          <T v="small" numberOfLines={2} style={{ fontFamily: font.semi }}>
            {p.album.title}
          </T>
          {showGroup ? (
            <T v="small" soft numberOfLines={1}>
              {p.groupName}
            </T>
          ) : null}
          {p.average !== null ? (
            <Average value={p.average} />
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}

/** A small filled pill to tap: a club, on someone's profile. A fact that isn't tapped is plain text (`Facts`). */
export function Chip({ label, onPress }: { label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => ({
        backgroundColor: c.fill,
        borderWidth: 1,
        borderColor: c.border,
        borderRadius: radius.pill,
        paddingVertical: 6,
        paddingHorizontal: space.lg,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <T v="small" color={c.ink} style={{ fontFamily: font.semi }}>
        {label}
      </T>
    </Pressable>
  );
}
