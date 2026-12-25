/**
 * What each screen looks like before its data arrives: the same pieces in the same places, at the
 * sizes the screen itself uses, as close to the real thing as can be. Words, tabs, fields and machines
 * that are always the same are drawn as they are, and what's still on its way is gray. When a screen's
 * layout changes, change its shapes here too.
 */
import React from 'react';
import { type StyleProp, StyleSheet, View, type ViewStyle } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { useAppleAccess } from '../lib/appleMusic';
import { useMe } from '../lib/session';
import { CheckBox } from '../ui/CheckBox';
import { INSET, OVERLAP, useCoverSize } from '../ui/CoverHero';
import { Icon, Star } from '../ui/Icon';
import { Card, Column, Columns, Divider, Row, Section, T } from '../ui/kit';
import { CHISELS } from '../ui/marks';
import { PANEL_ROW } from '../ui/PanelRow';
import { DISC } from '../ui/PlayRow';
import { ResultRowBones } from '../ui/ResultRow';
import { Bone, Skeleton, TextBone } from '../ui/Skeleton';
import { TapeDeckWaiting } from '../ui/tape/TapeDeck';
import { font, radius, size, space, useColors, useIsWide } from '../ui/theme';
import { TurntableWaiting } from '../ui/turntable/Turntable';
import { TvWaiting } from '../ui/tv/TvSet';
import { PICK_COVER } from './TodayCards';

const times = (n: number) => Array.from({ length: n }, (_, i) => i);
/** A full-size `Button`'s height, and a small one's. */
const BUTTON = 47;
const SMALL_BUTTON = 33;

type Width = number | `${number}%`;
/** How far across a name or a title reaches, by row, so they aren't all the same. */
const NAMES = [96, 64, 120, 80, 104, 72] as const;
const TITLES = ['58%', '42%', '70%', '50%', '64%', '38%', '55%', '47%'] as const;

// ==== Pieces more than one screen is made of ====

/** A text field or a box of numbers, outlined like the real one. */
function Box({ height, style, children }: { height: number; style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const c = useColors();
  return <View style={[{ height, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, alignItems: 'center', justifyContent: 'center' }, style]}>{children}</View>;
}

/** A `Field` with nothing typed in it yet. */
function FieldShape({ label, placeholder, value, multiline, height = multiline ? 96 : 48 }: { label?: string; placeholder?: string; value?: string; multiline?: boolean; height?: number }) {
  const c = useColors();
  return (
    <View style={{ gap: space.sm }}>
      {label ? <T v="label">{label}</T> : null}
      <Box height={height} style={{ alignItems: 'flex-start', justifyContent: multiline ? 'flex-start' : 'center', paddingHorizontal: space.lg, paddingVertical: multiline ? 11 : 0 }}>
        {value || placeholder ? <T color={value ? c.ink : c.placeholder}>{value || placeholder}</T> : null}
      </Box>
    </View>
  );
}

/** A small button or a chip, `width` across. */
const Pill = ({ width, height = SMALL_BUTTON }: { width: Width; height?: number }) => <Bone width={width} height={height} round={radius.pill} />;
const WideButton = () => <Pill width="100%" height={BUTTON} />;

/** A face, or a club's tile. */
const Face = ({ size: across }: { size: number }) => <Bone width={across} height={across} round={across / 2} />;
const Tile = ({ size: across }: { size: number }) => <Bone width={across} height={across} round={across * 0.29} />;

/** An album's title and artist in their marks (`AlbumTitle`): the pen's own shape. On a cover they're edged in the page's color, so they stand out from it. */
function MarkBones({ onCover, title = [250, 76], artist = [190, 34] }: { onCover?: boolean; title?: [number, number]; artist?: [number, number] }) {
  const c = useColors();
  const mark = ([width, height]: [number, number], chisel: number) => (
    <View style={{ width, height }}>
      <Svg width={width} height={height} viewBox="0 0 100 100" preserveAspectRatio="none">
        <Polygon points={CHISELS[chisel].join(' ')} fill={c.border} stroke={onCover ? c.bg : undefined} strokeWidth={onCover ? 3 : 0} vectorEffect="non-scaling-stroke" />
      </Svg>
    </View>
  );
  return (
    <View style={{ alignItems: 'flex-start' }}>
      {mark(title, 0)}
      {mark(artist, 1)}
    </View>
  );
}

/** Who picked it and what they said, in its speech bubble (`Said`). */
function SaidBones({ lines = 2 }: { lines?: 0 | 2 }) {
  const c = useColors();
  const face = lines ? 36 : 28;
  const point = 10;
  return (
    <View style={{ gap: space.md, alignItems: 'flex-start' }}>
      <Row gap={space.sm + 2} style={{ minHeight: lines ? 44 : undefined }}>
        <Face size={face} />
        <View>
          <TextBone width={74} />
          {lines ? <TextBone v="small" width={120} /> : null}
          {lines ? <TextBone v="small" width={96} /> : null}
        </View>
      </Row>
      <View style={{ alignSelf: 'stretch', backgroundColor: c.fill, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: space.md }}>
        <View style={{ position: 'absolute', left: face / 2 - point / 2, top: -point / 2, width: point, height: point, backgroundColor: c.fill, transform: [{ rotate: '45deg' }] }} />
        <TextBone v="note" width="92%" />
        <TextBone v="note" width="64%" />
      </View>
    </View>
  );
}

/** An album's songs: a number, a title and how long, a row each. */
function SongBones({ n, end = true }: { n: number; /** Its length at the end. */ end?: boolean }) {
  return (
    <View>
      {times(n).map((i) => (
        <Row key={i} gap={space.sm} style={{ minHeight: 46 }}>
          <T v="small" soft style={{ width: 22, fontVariant: ['tabular-nums'] }}>
            {i + 1}
          </T>
          <View style={{ flex: 1 }}>
            <TextBone v="track" width={TITLES[i % TITLES.length]} />
          </View>
          {end ? <TextBone v="small" width={28} /> : null}
        </Row>
      ))}
    </View>
  );
}

/** Numbers side by side in their boxes (`StatRow`). */
function StatBones({ n }: { n: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.md }}>
      {times(n).map((i) => (
        <Box key={i} height={86} style={{ flex: 1, gap: 2 }}>
          <TextBone v="title" width={34} />
          <TextBone v="small" width="62%" />
        </Box>
      ))}
    </View>
  );
}

/** Covers three across with what's under each (`PickGrid`). */
function PickBones({ n, lines }: { n: number; lines: number }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
      {times(n).map((i) => (
        <View key={i} style={{ width: 100, gap: 4 }}>
          <Bone height={100} round={10} />
          {times(lines).map((line) => (
            <TextBone key={line} v="small" width={(['82%', '64%', '44%'] as const)[line]} />
          ))}
        </View>
      ))}
    </View>
  );
}

// ==== The tabs ====

/** Today: a pick in its card (`CardBody`, TodayCards.tsx). */
export function TodaySkeleton() {
  const c = useColors();
  return (
    <Skeleton label="Loading today">
      <Columns
        main={
          <Card style={{ padding: space.lg, gap: space.md, backgroundColor: c.bg }}>
            <Row gap={space.sm}>
              <Tile size={24} />
              <TextBone width={96} />
            </Row>
            <Row gap={space.lg}>
              <Bone width={PICK_COVER} height={PICK_COVER} />
              <View style={{ flex: 1, gap: space.xs }}>
                <TextBone v="heading" width="72%" />
                <TextBone width="54%" />
              </View>
            </Row>
            <View>
              <TextBone width="96%" />
              <TextBone width="58%" />
            </View>
            <WideButton />
          </Card>
        }
      />
    </Skeleton>
  );
}

/** The Shelf: its numbers, the tabs, and a month of covers. */
export function ShelfSkeleton({ tile, cols }: { tile: number; cols: number }) {
  const c = useColors();
  return (
    <Skeleton label="Loading your shelf" gap={space.xl}>
      <View style={{ marginTop: space.md - space.xl }}>
        <TextBone v="title" width={34} />
        <T v="small" soft>
          Shared
        </T>
      </View>
      {/* `ShelfTabs`, with none of them marked yet. */}
      <View style={{ height: 52 + StyleSheet.hairlineWidth * 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
        <Row gap={space.xl - 4}>
          {['All', 'For you', 'From you'].map((tab) => (
            <T key={tab} v="track" soft>
              {tab}
            </T>
          ))}
        </Row>
        <Icon name="filter" size={20} color={c.inkFaint} />
      </View>
      <View style={{ gap: space.lg }}>
        <TextBone v="section" width={104} />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.md, rowGap: space.xl - 4 }}>
          {times(cols * 3).map((i) => (
            <View key={i} style={{ width: tile, gap: 2 }}>
              <Bone height={tile} round={2} style={{ marginBottom: space.xs + 2 }} />
              <TextBone v="small" width={(['76%', '88%', '60%'] as const)[i % 3]} />
              <TextBone v="small" width={(['92%', '58%', '70%'] as const)[i % 3]} />
              <TextBone v="small" width="72%" />
              <Row gap={5} style={{ minHeight: 28 }}>
                <Face size={20} />
                <Bone width={62} height={11} />
              </Row>
            </View>
          ))}
        </View>
      </View>
    </Skeleton>
  );
}

/** What you've lined up (Send): each club's in its own card. */
export function QueueSkeleton({ clubs = 1 }: { clubs?: number }) {
  const c = useColors();
  return (
    <Skeleton label="Loading your queue" gap={space.xl}>
      {times(Math.min(2, Math.max(1, clubs))).map((i) => (
        <Section
          key={i}
          title={clubs > 1 ? 'Your queue in' : 'Your queue'}
          leading={clubs > 1 ? <Tile size={24} /> : undefined}
          action={<TextBone v="small" width={88} />}
        >
          <Card>
            <Row>
              <Bone width={52} height={52} round={6} />
              <View style={{ flex: 1 }}>
                <TextBone width={i ? '46%' : '62%'} />
                <TextBone v="small" width={i ? '34%' : '42%'} />
                <Row gap={6} style={{ marginTop: 4 }}>
                  <Pill width={70} height={20} />
                  <TextBone v="small" width={78} />
                </Row>
              </View>
              <View>
                {(['chevronUp', 'chevronDown'] as const).map((icon) => (
                  <View key={icon} style={{ width: 30, height: 34, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon name={icon} size={18} color={c.border} />
                  </View>
                ))}
              </View>
            </Row>
          </Card>
        </Section>
      ))}
    </Skeleton>
  );
}

/** Your clubs in Settings (`ListRow`): one is enough, since most people are in one or two. */
export function ClubRowsSkeleton() {
  const c = useColors();
  return (
    <Skeleton label="Loading your clubs">
      <Row style={{ paddingVertical: space.md }}>
        <Tile size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <TextBone v="heading" width={152} />
          <TextBone v="small" width={132} />
        </View>
        <Icon name="chevronRight" size={18} color={c.inkFaint} />
      </Row>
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

// ==== People and clubs ====

/** Someone's profile: them in the middle, their numbers, and what they sent. */
export function PersonSkeleton({ isMe }: { isMe: boolean }) {
  return (
    <Skeleton label="Loading the profile" gap={space.xl}>
      <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.lg }}>
        <Face size={96} />
        <TextBone v="display" width={136} />
        <TextBone width={196} />
        <T soft>{isMe ? 'Your clubs' : 'Clubs you share'}</T>
        <Row gap={space.sm}>
          <Pill width={104} height={34} />
          <Pill width={72} height={34} />
        </Row>
      </View>
      <StatBones n={isMe ? 3 : 2} />
      {isMe ? null : (
        <View style={{ gap: space.lg }}>
          <TextBone v="label" width={118} />
          <StatBones n={3} />
        </View>
      )}
      <View style={{ gap: space.lg }}>
        <TextBone v="label" width={132} />
        <PickBones n={6} lines={3} />
      </View>
    </Skeleton>
  );
}

function GroupNumbers() {
  return (
    <>
      <StatBones n={3} />
      <Section title="Best rated here">
        <PickBones n={3} lines={2} />
      </Section>
    </>
  );
}

/** The top of a club's page (`GroupProfile`). */
export function GroupProfileSkeleton() {
  return (
    <Skeleton label="Loading the club's numbers" gap={space.xl}>
      <GroupNumbers />
    </Skeleton>
  );
}

/** A club's page: its numbers, the invite, and who's in it. */
export function GroupSkeleton() {
  const c = useColors();
  return (
    <Skeleton label="Loading the club" gap={space.xl}>
      <GroupNumbers />
      <Section title="Invite">
        <Card>
          <View>
            <TextBone width="94%" />
            <TextBone width="86%" />
            <TextBone width="52%" />
          </View>
          <View>
            <TextBone width="98%" />
            <TextBone width="22%" />
          </View>
          <Row wrap>
            <Pill width={146} />
            <Pill width={116} />
            <Pill width={147} />
          </Row>
        </Card>
      </Section>
      <View style={{ gap: space.lg }}>
        <TextBone v="label" width={66} />
        <Card style={{ gap: space.md }}>
          {times(3).map((i) => (
            <View key={i} style={{ gap: space.md }}>
              {i > 0 ? <Divider /> : null}
              <Row style={{ minHeight: 44 }}>
                <Face size={32} />
                <View style={{ flex: 1 }}>
                  <TextBone width={NAMES[i]} />
                </View>
                <Icon name="more" size={18} color={c.inkFaint} />
              </Row>
            </View>
          ))}
        </Card>
      </View>
    </Skeleton>
  );
}

// ==== A pick ====

/** Playing it (`PlayRow`): the record's panel, or the big button for YouTube Music, which seldom has a player here. */
function PlayBones() {
  const c = useColors();
  const me = useMe();
  const access = useAppleAccess();
  if (me.service === 'youtubeMusic') {
    return (
      <>
        <WideButton />
        {/* Add to Up next */}
        <Row gap={space.sm} style={{ minHeight: 44 }}>
          <Bone width={20} height={20} />
          <TextBone width={112} />
        </Row>
      </>
    );
  }
  // The record player, their own service, and Up next. The first is there only for an album that goes on it.
  const rows = me.recordPlayer && me.service === 'appleMusic' && access === 'authorized' ? [156, 144, 104] : [144, 104];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingLeft: space.md, borderRadius: radius.md, backgroundColor: c.fill }}>
      <Face size={DISC} />
      <View style={{ flex: 1 }}>
        {rows.map((width, i) => (
          <Row key={i} style={{ minHeight: PANEL_ROW, paddingRight: space.lg, justifyContent: 'space-between', borderTopWidth: i ? StyleSheet.hairlineWidth : 0, borderColor: c.border }}>
            <TextBone width={width} style={{ flexShrink: 1 }} />
            <Bone width={18} height={18} />
          </Row>
        ))}
      </View>
    </View>
  );
}

/** An album's page: the cover from edge to edge, its marks, who picked it, play and the songs, then your take. The page is `bleed` on a phone, like the real one. */
export function RecSkeleton() {
  const c = useColors();
  const wide = useIsWide();
  const { width, height } = useCoverSize('album');
  const intro = (
    <View>
      <Bone width={width} height={height} round={wide ? 4 : 0} />
      <View style={{ marginTop: -OVERLAP, paddingHorizontal: INSET }}>
        <MarkBones onCover />
      </View>
      <Column style={{ paddingTop: space.lg }}>
        <Row gap={space.lg}>
          <TextBone v="small" width={30} />
          <TextBone v="small" width={58} />
          <TextBone v="small" width={54} />
          <TextBone v="small" width={44} />
        </Row>
        <SaidBones />
        <PlayBones />
      </Column>
    </View>
  );
  const songs = (
    <Column>
      <TextBone v="section" width={64} />
      <View style={{ marginTop: -space.sm }}>
        <SongBones n={8} />
      </View>
    </Column>
  );
  const take = (
    <Column>
      <Section
        big
        title="Your take"
        action={
          <Row gap={space.sm}>
            <CheckBox on={false} />
            <T style={{ fontFamily: font.semi }}>Listened</T>
          </Row>
        }
      >
        <Row gap={space.sm}>
          {times(5).map((i) => (
            <Star key={i} size={36} filled={false} color={c.star} outline={c.inkFaint} />
          ))}
        </Row>
        <FieldShape multiline placeholder="What did you think?" />
      </Section>
    </Column>
  );
  const talk = (
    <Column>
      <Section big title="Talk about it">
        <FieldShape multiline height={56} />
      </Section>
    </Column>
  );
  return (
    <Skeleton label="Loading the album" gap={space.xxl}>
      <Columns
        main={
          <>
            {intro}
            {songs}
          </>
        }
        side={
          <>
            {take}
            {talk}
          </>
        }
      />
    </Skeleton>
  );
}

/** Lining one up: the album with its record out, who it's for, then the two notes that go with it. */
export function ComposeSkeleton({ clubs = 1 }: { clubs?: number }) {
  const c = useColors();
  const cover = 180;
  return (
    <Skeleton label="Loading the album" gap={space.xl}>
      <View style={{ gap: space.lg, alignItems: 'center' }}>
        <View style={{ width: cover * 1.34 }}>
          <Bone width={cover * 0.92} height={cover * 0.92} round={cover / 2} style={{ position: 'absolute', left: cover * 0.34, top: cover * 0.04 }} />
          {/* The page's color behind it, so the record stays behind the cover. */}
          <View style={{ width: cover + 4, height: cover, borderRadius: 10, backgroundColor: c.bg }}>
            <Bone width={cover} height={cover} round={10} />
          </View>
        </View>
        <View style={{ alignSelf: 'stretch', gap: space.md }}>
          <MarkBones />
          <Row gap={space.lg}>
            <TextBone v="small" width={30} />
            <TextBone v="small" width={58} />
            <TextBone v="small" width={54} />
          </Row>
        </View>
      </View>
      {clubs > 1 ? (
        <Section title="Club">
          <Row gap={space.sm}>
            <Pill width={134} height={37} />
            <Pill width={86} height={37} />
          </Row>
        </Section>
      ) : null}
      <TextBone width={104} />
      <FieldShape label="Why they'll like it (optional)" placeholder="e.g. Put this on for your run." multiline />
      <FieldShape label="What it means to me (optional)" placeholder="e.g. I played this on repeat the summer I moved." multiline />
      <SongBones n={5} end={false} />
    </Skeleton>
  );
}

// ==== Invites ====

/** An invite you've opened: which club, and who's in it. */
export function JoinSkeleton() {
  const c = useColors();
  return (
    <Skeleton label="Loading the invite">
      <Card>
        <TextBone v="title" width="68%" />
        <View style={{ gap: space.md }}>
          {times(2).map((i) => (
            <Row key={i} gap={space.sm}>
              <Face size={28} />
              <TextBone width={NAMES[i + 1]} />
            </Row>
          ))}
        </View>
        <T soft>You'll line up albums for each other, and one arrives for you each day.</T>
        <WideButton />
        <View style={{ height: BUTTON, alignItems: 'center', justifyContent: 'center' }}>
          <T color={c.accent} style={{ fontFamily: font.semi }}>
            Not now
          </T>
        </View>
      </Card>
    </Skeleton>
  );
}

/** An invite opened before signing in: what it's to, and the way in. */
export function InvitedSkeleton({ signedIn }: { signedIn: boolean }) {
  return (
    <Skeleton label="Loading the invite">
      <TextBone v="title" width="82%" />
      <T>One album a day, picked by someone who knows you. You'll line up albums for them too.</T>
      {signedIn ? null : <T soft>Enter your email and we'll send you a code. There's no password to make.</T>}
      <WideButton />
    </Skeleton>
  );
}

/** The page that prints an invite: what it is, its three fields, and Print. */
export function InviteSheetSkeleton({ signoff }: { signoff: string }) {
  return (
    <Skeleton label="Loading the invite" gap={space.xl}>
      <View>
        <TextBone width="98%" />
        <TextBone width="90%" />
        <TextBone width="86%" />
      </View>
      <Card>
        <FieldShape label="Who it's for" placeholder="Their name" />
        <FieldShape label="A note (optional)" placeholder="e.g. Happy birthday." multiline />
        <FieldShape label="Signed" value={signoff} />
      </Card>
      <WideButton />
      <View>
        <TextBone v="small" width="90%" />
        <TextBone v="small" width="28%" />
      </View>
      <Section title="Preview">
        <Bone height={420} round={radius.lg} />
      </Section>
    </Skeleton>
  );
}

// ==== The machines ====

/** A machine, and what goes under it (beside it on a wide window). */
function MachinePage({ machine, under, style }: { machine: React.ReactNode; under: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const wide = useIsWide();
  return (
    <Skeleton label="Loading the player" gap={wide ? space.xxl : space.lg} style={wide ? { flexDirection: 'row', alignItems: 'flex-start' } : undefined}>
      <View style={[{ alignItems: 'center' }, style]}>{machine}</View>
      <View style={{ flex: wide ? 1 : undefined }}>{under}</View>
    </Skeleton>
  );
}

/** The record player with a plain record on it, and the sides' songs. */
export function RecordPlayerSkeleton({ k }: { k: number }) {
  return (
    <MachinePage
      machine={<TurntableWaiting k={k} label={(across) => <Bone width={across} height={across} round={across / 2} />} />}
      under={
        <View style={{ gap: space.sm }}>
          <TextBone v="section" width={70} />
          <SongBones n={6} />
        </View>
      }
    />
  );
}

/** The tape deck, which has nothing under it until its tape is going. */
export function TapeDeckSkeleton({ k }: { k: number }) {
  return <MachinePage machine={<TapeDeckWaiting k={k} />} under={null} />;
}

/** The TV switched off, with what's on and who sent it under it. */
export function TvSkeleton({ width }: { width: number }) {
  const wide = useIsWide();
  return (
    <MachinePage
      style={{ marginHorizontal: wide ? 0 : -space.xl, marginBottom: space.md }}
      machine={<TvWaiting width={width} />}
      under={
        <View style={{ gap: space.xl, paddingTop: wide ? space.xxl : 0 }}>
          <MarkBones title={[230, Math.round(size.display * 1.14)]} artist={[130, Math.round(size.section * 1.2)]} />
          <SaidBones lines={0} />
        </View>
      }
    />
  );
}
