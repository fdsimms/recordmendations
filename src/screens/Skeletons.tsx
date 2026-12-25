/**
 * What each screen looks like before its data arrives: the same pieces in the same places, at the
 * sizes the screen itself uses. When a screen's layout changes, change its shapes here too.
 */
import React from 'react';
import { type StyleProp, View, type ViewStyle } from 'react-native';
import { Card, Column, Columns, Row } from '../ui/kit';
import { INSET, OVERLAP, useCoverSize } from '../ui/CoverHero';
import { ResultRowBones } from '../ui/ResultRow';
import { Bone, Skeleton, TextBone } from '../ui/Skeleton';
import { radius, space, useColors, useIsWide } from '../ui/theme';
import { PICK_COVER } from './TodayCards';

const times = (n: number) => Array.from({ length: n }, (_, i) => i);
/** A full-size `Button`'s height. */
const BUTTON = 47;

/** A text field or a box of numbers: outlined like the real one, with nothing in it yet or with `children`. */
function Box({ height, style, children }: { height: number; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const c = useColors();
  return <View style={[{ height, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }, style]}>{children}</View>;
}

/** Today: the day, and a pick in its card (`CardBody`, TodayCards.tsx). `named`: the app's name is above it, and the day sits closer to it than the rest of the page. */
export function TodaySkeleton({ named }: { named: boolean }) {
  return (
    <Skeleton label="Loading today" gap={space.xl}>
      <TextBone v="small" width={150} style={{ marginTop: (named ? space.md : 0) - space.xl }} />
      <Columns
        main={
          <Card style={{ padding: space.lg, gap: space.md }}>
            <Row gap={space.sm}>
              <Bone width={24} height={24} round={7} />
              <TextBone width={120} />
            </Row>
            <Row gap={space.lg}>
              <Bone width={PICK_COVER} height={PICK_COVER} />
              <View style={{ flex: 1, gap: space.xs }}>
                <TextBone v="heading" width="85%" />
                <TextBone width="55%" />
              </View>
            </Row>
            <View>
              <TextBone width="95%" />
              <TextBone width="60%" />
            </View>
            <Bone height={BUTTON} round={radius.pill} />
          </Card>
        }
      />
    </Skeleton>
  );
}

/** The Shelf: its two numbers, the tabs, and a month of covers. */
export function ShelfSkeleton({ tile, cols }: { tile: number; cols: number }) {
  return (
    <Skeleton label="Loading your shelf" gap={space.xl}>
      <Row gap={space.xl} style={{ alignItems: 'flex-start', marginTop: space.md - space.xl }}>
        {[60, 130].map((w) => (
          <View key={w}>
            <TextBone v="title" width={44} />
            <TextBone v="small" width={w} />
          </View>
        ))}
      </Row>
      <Row gap={space.xl} style={{ height: 54 }}>
        {[28, 62, 74].map((w) => (
          <TextBone key={w} v="track" width={w} />
        ))}
      </Row>
      <View style={{ gap: space.lg }}>
        <TextBone v="section" width={130} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.xl - 4 }}>
          {times(cols * 3).map((i) => (
            <View key={i} style={{ width: tile, gap: 2 }}>
              <Bone height={tile} round={2} style={{ marginBottom: space.xs + 2 }} />
              <TextBone width="85%" />
              <TextBone v="small" width="60%" />
              <TextBone v="small" width="70%" />
            </View>
          ))}
        </View>
      </View>
    </Skeleton>
  );
}

/** Numbers side by side in their boxes (`StatRow`). */
export function StatRowSkeleton({ n = 3 }: { n?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      {times(n).map((i) => (
        <Box key={i} height={86} style={{ flex: 1, gap: 2 }}>
          <TextBone v="title" width={40} />
          <TextBone v="small" width="60%" />
        </Box>
      ))}
    </View>
  );
}

/** Covers three across with a name under each (`PickGrid`). */
function PickGridSkeleton({ n = 6 }: { n?: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {times(n).map((i) => (
        <View key={i} style={{ width: 100, gap: 4 }}>
          <Bone height={100} round={10} />
          <TextBone v="small" width="80%" />
        </View>
      ))}
    </View>
  );
}

/** Someone's profile: them in the middle, their numbers, and what they sent. */
export function PersonSkeleton() {
  return (
    <Skeleton label="Loading the profile" gap={space.xl}>
      <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.lg }}>
        <Bone width={96} height={96} round={48} />
        <TextBone v="display" width={150} />
        <TextBone width={130} />
        <TextBone width={110} />
        <Bone width={120} height={33} round={radius.pill} />
      </View>
      <StatRowSkeleton n={2} />
      <View style={{ gap: space.lg }}>
        <TextBone v="label" width={120} />
        <StatRowSkeleton />
      </View>
      <View style={{ gap: space.lg }}>
        <TextBone v="label" width={110} />
        <PickGridSkeleton />
      </View>
    </Skeleton>
  );
}

/** The numbers at the top of a club's page (`GroupProfile`). */
export function GroupProfileSkeleton() {
  return (
    <Skeleton label="Loading the club's numbers">
      <StatRowSkeleton />
    </Skeleton>
  );
}

/** A club's page: its numbers, the invite, and who's in it. */
export function GroupSkeleton() {
  return (
    <Skeleton label="Loading the club" gap={space.xl}>
      <StatRowSkeleton />
      <View style={{ gap: space.lg }}>
        <TextBone v="label" width={60} />
        <Card>
          <View>
            <TextBone width="95%" />
            <TextBone width="70%" />
          </View>
          <TextBone width="80%" />
          <Row wrap>
            <Bone width={132} height={36} round={radius.pill} />
            <Bone width={96} height={36} round={radius.pill} />
          </Row>
        </Card>
      </View>
      <View style={{ gap: space.lg }}>
        <TextBone v="label" width={80} />
        <Card>
          <PeopleBones widths={[110, 80, 130]} size={32} />
        </Card>
      </View>
    </Skeleton>
  );
}

/** A face and a name, a row each. */
function PeopleBones({ widths, size }: { widths: number[]; size: number }) {
  return (
    <>
      {widths.map((w) => (
        <Row key={w} style={{ minHeight: size }}>
          <Bone width={size} height={size} round={size / 2} />
          <TextBone width={w} />
        </Row>
      ))}
    </>
  );
}

/** An album's title and artist in their marks (`AlbumTitle`). On the page's own color, so they stand out where they lie over the cover. */
function MarkBones() {
  const c = useColors();
  return (
    <View style={{ alignItems: 'flex-start' }}>
      {[
        [230, 46],
        [150, 32],
      ].map(([width, height]) => (
        <View key={width} style={{ backgroundColor: c.bg, padding: 3, borderRadius: 4 }}>
          <Bone width={width} height={height} round={2} />
        </View>
      ))}
    </View>
  );
}

/** An album's page: the cover from edge to edge, its marks, who picked it, and play. The page is `bleed` on a phone, like the real one. */
export function RecSkeleton() {
  const wide = useIsWide();
  const { width, height } = useCoverSize('album');
  const intro = (
    <View>
      <Bone width={width} height={height} round={wide ? 4 : 0} />
      <View style={{ marginTop: -OVERLAP, paddingHorizontal: INSET }}>
        <MarkBones />
      </View>
      <Column style={{ paddingTop: space.lg }}>
        <Row gap={space.lg}>
          <TextBone v="small" width={38} />
          <TextBone v="small" width={70} />
          <TextBone v="small" width={60} />
        </Row>
        <Row>
          <Bone width={36} height={36} round={18} />
          <View style={{ flex: 1 }}>
            <TextBone width="45%" />
            <TextBone v="small" width="60%" />
          </View>
        </Row>
        <Row gap={space.lg}>
          <Bone width={92} height={92} round={46} />
          <TextBone width={150} />
        </Row>
      </Column>
    </View>
  );
  const take = (
    <Column>
      <TextBone v="section" width={110} />
      <Bone width={210} height={36} />
      <Box height={96} />
    </Column>
  );
  return (
    <Skeleton label="Loading the album" gap={space.xxl}>
      <Columns main={intro} side={take} />
    </Skeleton>
  );
}

/** Lining one up: the album, then the two notes that go with it. */
export function ComposeSkeleton() {
  return (
    <Skeleton label="Loading the album" gap={space.xl}>
      <View style={{ gap: space.lg, alignItems: 'center' }}>
        {/* As wide as the cover with its record out (`AlbumArt`). */}
        <View style={{ width: 180 * 1.34 }}>
          <Bone width={180} height={180} round={10} />
        </View>
        <View style={{ alignSelf: 'stretch', gap: space.md }}>
          <MarkBones />
          <TextBone v="small" width={170} />
        </View>
      </View>
      <TextBone width="70%" />
      {[130, 150].map((w) => (
        <View key={w} style={{ gap: space.sm }}>
          <TextBone v="label" width={w} />
          <Box height={96} />
        </View>
      ))}
      <Bone height={BUTTON} round={radius.pill} />
    </Skeleton>
  );
}

/** Results being looked for: covers and names, a row each. */
export function ResultsSkeleton({ label, n = 6 }: { label: string; n?: number }) {
  return (
    <Skeleton label={label} gap={space.md}>
      {times(n).map((i) => (
        <ResultRowBones key={i} i={i} />
      ))}
    </Skeleton>
  );
}

/** What you've lined up (Send): two picks in their card. */
export function QueueSkeleton() {
  return (
    <Skeleton label="Loading your queue">
      <TextBone v="label" width={90} />
      <Card>
        {['55%', '70%'].map((w) => (
          <Row key={w}>
            <Bone width={52} height={52} round={6} />
            <View style={{ flex: 1 }}>
              <TextBone width={w as `${number}%`} />
              <TextBone v="small" width="40%" />
              <TextBone v="small" width="30%" />
            </View>
          </Row>
        ))}
      </Card>
    </Skeleton>
  );
}

/** Your clubs in Settings (`ListRow`): one is enough, since most people are in one or two. */
export function ClubRowsSkeleton() {
  return (
    <Skeleton label="Loading your clubs">
      <Row style={{ paddingVertical: space.md }}>
        <Bone width={36} height={36} round={10} />
        <View style={{ flex: 1, gap: 2 }}>
          <TextBone width="45%" />
          <TextBone v="small" width="65%" />
        </View>
      </Row>
    </Skeleton>
  );
}

/** An invite you've opened: which club, and who's in it. */
export function JoinSkeleton() {
  return (
    <Skeleton label="Loading the invite">
      <Card>
        <TextBone v="title" width="65%" />
        <View style={{ gap: space.md }}>
          <PeopleBones widths={[60, 90, 50]} size={28} />
        </View>
        <View>
          <TextBone width="95%" />
          <TextBone width="55%" />
        </View>
        <Bone height={BUTTON} round={radius.pill} />
      </Card>
    </Skeleton>
  );
}

/** An invite opened before signing in: what it's to, and the way in. */
export function InvitedSkeleton() {
  return (
    <Skeleton label="Loading the invite">
      <TextBone v="title" width="80%" />
      <View>
        <TextBone width="95%" />
        <TextBone width="75%" />
      </View>
      <Bone height={BUTTON} round={radius.pill} />
    </Skeleton>
  );
}

/** The page that prints an invite: what it is, its three fields, and Print. */
export function InviteSheetSkeleton() {
  return (
    <Skeleton label="Loading the invite" gap={space.xl}>
      <View>
        <TextBone width="95%" />
        <TextBone width="60%" />
      </View>
      <Card>
        {[48, 96, 48].map((h, i) => (
          <View key={i} style={{ gap: space.sm }}>
            <TextBone v="label" width={100} />
            <Box height={h} />
          </View>
        ))}
      </Card>
      <Bone height={BUTTON} round={radius.pill} />
    </Skeleton>
  );
}

/** The record player or the tape deck before the pick it plays is here: the machine, `width` by `height`, and a few lines under it. */
export function MachineSkeleton({ width, height, above = 0 }: { width: number; height: number; /** The TV's aerial, which stands clear of the set. */ above?: number }) {
  const wide = useIsWide();
  const lines = (
    <View style={{ gap: space.lg, flex: wide ? 1 : undefined }}>
      {(['60%', '75%', '50%', '65%'] as const).map((w) => (
        <TextBone key={w} v="track" width={w} />
      ))}
    </View>
  );
  const machine = <Bone width={width} height={height} round={radius.lg} style={{ marginTop: above, alignSelf: wide ? undefined : 'center' }} />;
  return (
    <Skeleton label="Loading the player" gap={wide ? space.xxl : space.xl} style={wide ? { flexDirection: 'row' } : undefined}>
      {machine}
      {lines}
    </Skeleton>
  );
}
