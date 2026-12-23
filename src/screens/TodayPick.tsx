/**
 * An album on Today, in its cover's colors from one edge of the page to the other: the one that
 * arrived for you, with what its sender said, the play button and your stars, or your own pick on
 * the day a club gets it.
 */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { recPath } from '../../shared/recPath';
import { kindNoun, type Delivery, type TodayGroup } from '../../shared/types';
import { messageOf, patch } from '../lib/api';
import { notify } from '../lib/confirm';
import { usePickPlay } from '../lib/pickPlay';
import { useMe } from '../lib/session';
import { invalidate } from '../lib/useApi';
import { AlbumFacts } from '../ui/Album';
import { AlbumArt } from '../ui/AlbumArt';
import { AlbumTheme, useAlbumColors } from '../ui/AlbumTheme';
import { ListenedToggle } from '../ui/CheckBox';
import { CoverHero } from '../ui/CoverHero';
import { Icon } from '../ui/Icon';
import { Button, Card, Column, Divider, Row, T } from '../ui/kit';
import { Byline, Note } from '../ui/Note';
import { PlayRow } from '../ui/PlayRow';
import { Stars } from '../ui/Stars';
import { radius, space, useColors, useIsWide } from '../ui/theme';
import type { CoverColors } from '../../shared/albumColors';

/** One album's part of the page. The first starts at the top of the window, where its club's label clears the status bar. */
function Band({ cover, first, label, children }: { cover: CoverColors | null; first?: boolean; label?: React.ReactNode; children: React.ReactNode }) {
  const colors = useAlbumColors(cover);
  const insets = useSafeAreaInsets();
  const wide = useIsWide();
  // The page is already this color behind the first one.
  const back = first ? undefined : { backgroundColor: colors?.bg, paddingBottom: space.xl, ...(wide && colors ? { padding: space.xl, borderRadius: radius.md } : null) };
  return (
    <AlbumTheme colors={colors}>
      <View style={back}>
        {children}
        {label ? <View style={{ position: 'absolute', top: (first && !wide ? insets.top : 0) + space.md + (wide && !first && colors ? space.xl : 0), left: space.lg - 2 + (wide && !first && colors ? space.xl : 0), right: 72, alignItems: 'flex-start' }}>{label}</View> : null}
      </View>
    </AlbumTheme>
  );
}

export function TodayPick({ d, first, label, onChange, children }: { d: Delivery; first: boolean; label: React.ReactNode; onChange: (d: Delivery) => void; children?: React.ReactNode }) {
  const me = useMe();
  const play = usePickPlay(d.recId, d.album, me);
  const [saving, setSaving] = useState(false);
  const rate = async (rating: number | null) => {
    onChange({ ...d, mine: { ...d.mine, rating }, unsent: true });
    setSaving(true);
    try {
      onChange(await patch<Delivery>(`/deliveries/${d.id}`, { rating }));
      invalidate();
    } catch (e) {
      onChange(d);
      notify("Couldn't save your rating", messageOf(e));
    } finally {
      setSaving(false);
    }
  };
  // The stars save to a draft. The group sees the rating once it's submitted.
  const submit = async () => {
    setSaving(true);
    try {
      onChange(await patch<Delivery>(`/deliveries/${d.id}`, { submit: true }));
      invalidate();
    } catch (e) {
      notify("Couldn't submit your rating", messageOf(e));
    } finally {
      setSaving(false);
    }
  };
  const listened = async () => {
    try {
      onChange(await patch<Delivery>(`/deliveries/${d.id}`, { listened: !d.mine.listenedAt }));
    } catch (e) {
      notify("Couldn't save that", messageOf(e));
    }
  };
  const open = () => router.push(`/rec/${d.recId}`);
  return (
    <Band cover={d.album.coverColors} first={first} label={label}>
      <CoverHero album={d.album} crop level={2} onCover={open} onTitle={open} titleLabel={`${d.album.title} by ${d.album.artist}. Open details.`} />
      <Column style={{ paddingTop: space.lg }}>
        <Pressable onPress={open} accessible={false} style={{ gap: space.lg }}>
          <AlbumFacts album={d.album} short />
          <Note note={d.note} meaning={d.meaning} />
          <Byline who={d.from} lines={d.toEveryone && !d.club ? ['Picked this for everyone'] : []} />
        </Pressable>
        <PlayRow album={d.album} me={me} play={play} />
        <Divider />
        <Row wrap style={{ justifyContent: 'space-between' }}>
          {d.ratings ? <Stars value={d.mine.rating} onChange={(n) => void rate(n)} size={30} /> : null}
          <ListenedToggle on={!!d.mine.listenedAt} onPress={() => void listened()} />
        </Row>
        <TakeBox note={d.mine.note} onPress={() => router.push(recPath(d.recId, 'take'))} />
        {d.unsent && (d.mine.rating !== null || d.mine.note) ? <Button label="Submit your take" onPress={() => void submit()} busy={saving} /> : null}
        {d.commentCount ? <CommentsLink count={d.commentCount} unread={d.unreadComments} onPress={() => router.push(recPath(d.recId, 'talk'))} /> : null}
        {children}
      </Column>
    </Band>
  );
}

/** What you wrote so far, or room for it. Writing happens on the album's page, where this opens. */
function TakeBox({ note, onPress }: { note: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={note ? 'Edit your note' : 'Write what you thought'}
      style={({ pressed }) => ({ minHeight: 50, justifyContent: 'center', paddingHorizontal: space.lg, paddingVertical: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, opacity: pressed ? 0.8 : 1 })}
    >
      <T color={note ? undefined : c.placeholder} numberOfLines={3}>
        {note || 'What did you think?'}
      </T>
    </Pressable>
  );
}

function CommentsLink({ count, unread, onPress }: { count: number; unread: number; onPress: () => void }) {
  const c = useColors();
  const n = unread || count;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, opacity: pressed ? 0.7 : 1 })}>
      <Icon name="chat" size={20} color={unread ? c.accent : c.inkSoft} />
      <T style={{ textDecorationLine: 'underline' }}>
        {n} {unread ? 'new ' : ''}
        {n === 1 ? 'comment' : 'comments'}
      </T>
    </Pressable>
  );
}

/** Where everyone gets the same pick, the day it's yours: who has it and who has listened so far. `big` when it's the only album today. */
export function MyPick({ pick, groupName, big, first, label, children }: { pick: NonNullable<TodayGroup['myPick']>; groupName: string; big?: boolean; first?: boolean; label?: React.ReactNode; children?: React.ReactNode }) {
  const me = useMe();
  const play = usePickPlay(pick.recId, pick.album, me);
  const heading = `Today's ${kindNoun(pick.album.kind)} is your pick`;
  const listened = `${pick.listened} of ${pick.members} in ${groupName} ${pick.listened === 1 ? 'has' : 'have'} listened`;
  const open = () => router.push(`/rec/${pick.recId}`);
  if (big) {
    return (
      <Band cover={pick.album.coverColors} first={first} label={label}>
        <CoverHero album={pick.album} crop level={2} onCover={open} onTitle={open} titleLabel={`${pick.album.title} by ${pick.album.artist}. Open details.`} />
        <Column style={{ paddingTop: space.lg }}>
          <View style={{ gap: space.xs }}>
            <T v="note">{heading}</T>
            <T soft>{listened}</T>
          </View>
          <PlayRow album={pick.album} me={me} play={play} />
          <Button label="Open details" kind="secondary" onPress={open} />
          {children}
        </Column>
      </Band>
    );
  }
  return (
    <Card onPress={open} style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg }}>
      <AlbumArt uri={pick.album.artworkUrl} size={72} radius={2} />
      <View style={{ flex: 1, gap: 2 }}>
        <T v="small" soft>
          {heading}
        </T>
        <T v="track" numberOfLines={1}>
          {pick.album.title}
        </T>
        <T v="small" soft numberOfLines={1}>
          {pick.album.artist}
        </T>
        <T v="small" soft>
          {listened}
        </T>
      </View>
    </Card>
  );
}
