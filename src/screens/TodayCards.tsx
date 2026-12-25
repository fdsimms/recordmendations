/**
 * A pick on Today: a small card in its cover's colors, with enough to know what it is and play it.
 * Rating, notes and the rest are on the pick's own page, which the card opens.
 */
import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { CoverColors } from '../../shared/albumColors';
import { kindNoun, type Delivery, type Me, type TodayGroup } from '../../shared/types';
import { openLink } from '../lib/open';
import { DECK_NAMES, usePickPlay, type PickPlay } from '../lib/pickPlay';
import { useMe } from '../lib/session';
import { ownPlace } from '../ui/Album';
import { AlbumArt } from '../ui/AlbumArt';
import { AlbumTheme, useAlbumColors } from '../ui/AlbumTheme';
import { ClubTile } from '../ui/ClubTile';
import { Button, Row, T } from '../ui/kit';
import { font, radius, space, useColors } from '../ui/theme';

export const PICK_COVER = 104;

type Club = TodayGroup['group'];

export function PickCard({ d, group }: { d: Delivery; group: Club }) {
  const me = useMe();
  const play = usePickPlay(d.recId, d.album, me);
  return (
    <Card cover={d.album.coverColors} recId={d.recId} group={group} album={d.album} me={me} play={play}>
      <T numberOfLines={3}>
        {d.note ? (
          <>
            <T style={{ fontFamily: font.semi }}>{d.from.name}:</T> {d.note}
          </>
        ) : (
          `From ${d.from.name}`
        )}
      </T>
    </Card>
  );
}

/** Where everyone gets the same pick, the day it's yours: who has listened so far. */
export function MyPickCard({ pick, group }: { pick: NonNullable<TodayGroup['myPick']>; group: Club }) {
  const me = useMe();
  const play = usePickPlay(pick.recId, pick.album, me);
  return (
    <Card cover={pick.album.coverColors} recId={pick.recId} group={group} album={pick.album} me={me} play={play}>
      <View style={{ gap: space.xs }}>
        <T style={{ fontFamily: font.semi }}>Today's {kindNoun(pick.album.kind)} is your pick</T>
        <T soft>
          {pick.listened} of {pick.members} {pick.listened === 1 ? 'has' : 'have'} listened
        </T>
      </View>
    </Card>
  );
}

function Card({ cover, children, ...rest }: CardProps & { cover: CoverColors | null }) {
  const colors = useAlbumColors(cover);
  return (
    <AlbumTheme colors={colors}>
      <CardBody {...rest}>{children}</CardBody>
    </AlbumTheme>
  );
}

interface CardProps {
  recId: string;
  group: Club;
  album: NonNullable<TodayGroup['myPick']>['album'];
  me: Me;
  play: PickPlay | null;
  children: React.ReactNode;
}

/** Plays it. While it's on the record player or the tape deck the button opens that instead, so it says so, and is quieter: the bar has the pause. */
function PlayButton({ play }: { play: PickPlay }) {
  const { deck, playing, busy, press } = play;
  if (playing && deck) return <Button label={`Open the ${DECK_NAMES[deck]}`} icon={deck === 'record' ? 'disc' : undefined} kind="secondary" busy={busy} onPress={press} style={{ paddingHorizontal: space.lg }} />;
  return <Button label={playing ? 'Pause' : 'Play'} icon={playing ? 'pause' : 'play'} busy={busy} onPress={press} />;
}

/** Inside the theme, so it reads the cover's colors. */
function CardBody({ recId, group, album, me, play, children }: CardProps) {
  const c = useColors();
  const own = ownPlace(album, me);
  return (
    <View style={{ backgroundColor: c.bg, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, padding: space.lg, gap: space.md }}>
      {/* The button below sits outside this, since a button can't be inside another on the web. */}
      <Pressable onPress={() => router.push(`/rec/${recId}`)} accessibilityRole="button" style={({ pressed }) => ({ gap: space.md, opacity: pressed ? 0.8 : 1 })}>
        <Row gap={space.sm}>
          <ClubTile name={group.name} color={group.color} size={24} />
          <T level={2} numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.semi }}>
            {group.name}
          </T>
        </Row>
        <Row gap={space.lg}>
          <AlbumArt uri={album.artworkUrl} size={PICK_COVER} radius={radius.sm} />
          <View style={{ flex: 1, gap: space.xs }}>
            <T v="heading" numberOfLines={3}>
              {album.title}
            </T>
            <T soft numberOfLines={2}>
              {album.artist}
            </T>
          </View>
        </Row>
        {children}
      </Pressable>
      {play ? (
        <PlayButton play={play} />
      ) : (
        <>
          <Button label={own.label} icon="play" onPress={() => void openLink(own.url)} />
          {own.hint ? (
            <T v="small" soft>
              {own.hint}
            </T>
          ) : null}
        </>
      )}
    </View>
  );
}
