/** One album or episode in a list you pick from: its cover and title, a line for each detail with how long it is at the end of the last, and an arrow. */
import React from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { AlbumArt } from './AlbumArt';
import { Icon } from './Icon';
import { Row, T } from './kit';
import { Bone, TextBone } from './Skeleton';
import { font, space, useColors } from './theme';

const COVER = 56;
const ARROW = 20;

export function ResultRow({ art, title, details, length, onPress, busy }: { art: string | null; title: string; details: (string | null | undefined)[]; length?: string | null; onPress: () => void; busy: boolean }) {
  const c = useColors();
  const lines = details.filter((line): line is string => !!line);
  return (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', gap: space.md, alignItems: 'center', paddingVertical: 4, opacity: pressed || busy ? 0.6 : 1 })}>
      <AlbumArt uri={art} size={COVER} radius={6} />
      <View style={{ flex: 1 }}>
        <T numberOfLines={1} style={{ fontFamily: font.semi }}>
          {title}
        </T>
        {lines.slice(0, -1).map((line) => (
          <T key={line} v="small" soft numberOfLines={1}>
            {line}
          </T>
        ))}
        <Row gap={space.sm} style={{ justifyContent: 'space-between' }}>
          <T v="small" soft numberOfLines={1} style={{ flexShrink: 1 }}>
            {lines.at(-1)}
          </T>
          {length ? (
            <T v="small" soft>
              {length}
            </T>
          ) : null}
        </Row>
      </View>
      {/* As wide either way, so the words don't move when it's tapped. */}
      <View style={{ width: ARROW, alignItems: 'center' }}>{busy ? <ActivityIndicator size="small" color={c.inkSoft} /> : <Icon name="chevronRight" size={18} color={c.inkFaint} />}</View>
    </Pressable>
  );
}

const TITLES = ['62%', '45%', '74%', '52%'] as const;
const DETAILS = ['38%', '50%', '30%', '44%'] as const;

/** A row before it's here. `i` is which one, so they aren't all the same length. */
export function ResultRowBones({ i = 0 }: { i?: number }) {
  const c = useColors();
  return (
    <Row style={{ paddingVertical: 4 }}>
      <Bone width={COVER} height={COVER} round={6} />
      <View style={{ flex: 1 }}>
        <TextBone width={TITLES[i % TITLES.length]} />
        <TextBone v="small" width={DETAILS[i % DETAILS.length]} />
      </View>
      <View style={{ width: ARROW, alignItems: 'center' }}>
        <Icon name="chevronRight" size={18} color={c.inkFaint} />
      </View>
    </Row>
  );
}
