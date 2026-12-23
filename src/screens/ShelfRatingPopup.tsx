/** The little card a shelf tile's rating circle opens: who they are, and what they wrote that didn't fit under the cover. */
import { router } from 'expo-router';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { kindNoun, type HistoryItem, type ShelfReview } from '../../shared/types';
import type { TileRater, TileRow } from '../../shared/shelf';
import { Average } from '../ui/Average';
import { Button, Row, T } from '../ui/kit';
import { Stars } from '../ui/Stars';
import { radius, space, useColors } from '../ui/theme';
import { PersonDot } from './PersonDot';
import type { AvatarLook } from '../../shared/avatar';

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function RatingPopup({ h, row, onClose }: { h: HistoryItem; row: TileRow; onClose: () => void }) {
  const c = useColors();
  const open = () => {
    onClose();
    router.push(`/rec/${h.recId}`);
  };
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <View
          accessibilityViewIsModal
          style={{ width: '100%', maxWidth: 340, maxHeight: '80%', borderRadius: radius.lg, backgroundColor: c.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, boxShadow: c.float }}
        >
          <ScrollView contentContainerStyle={{ gap: space.md, padding: space.lg }}>
            <Body h={h} row={row} onClose={onClose} onOpen={open} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Header({ name, look, title, sub, average, dashed, onClose }: { name: string | null; look?: AvatarLook; title: string; sub?: string; average?: number; dashed?: boolean; onClose: () => void }) {
  return (
    <Row style={{ alignItems: 'center' }}>
      {name || dashed ? <PersonDot name={name} look={look} size={36} dashed={dashed} /> : null}
      <View style={{ flex: 1 }}>
        <T level={2} v="heading">{title}</T>
        {sub ? (
          <T v="small" soft>
            {sub}
          </T>
        ) : null}
        {average ? <Average label value={average} /> : null}
      </View>
      <Button label="Close" kind="secondary" small onPress={onClose} />
    </Row>
  );
}

function Body({ h, row, onClose, onOpen }: { h: HistoryItem; row: TileRow; onClose: () => void; onOpen: () => void }) {
  const c = useColors();
  switch (row.kind) {
    case 'rated': {
      const { rater, mine } = row;
      const when = rater.review.reviewedAt ?? rater.review.listenedAt;
      return (
        <>
          <Header name={rater.who.name} look={rater.who.avatar} title={mine ? 'You' : rater.who.name} sub={when ? `Rated ${shortDate(when)}` : undefined} onClose={onClose} />
          <Stars value={rater.rating} size={22} color={mine ? c.star : c.starOther} who={mine ? 'You' : rater.who.name} />
          <Said review={rater.review} />
          <Button label={`Open ${kindNoun(h.album.kind)}`} onPress={onOpen} />
        </>
      );
    }
    case 'prompt':
      return (
        <>
          <Header name={row.who.name} title="You" dashed onClose={onClose} />
          <T>You haven't rated this yet.</T>
          <Button label="Rate it" onPress={onOpen} />
        </>
      );
    case 'waiting':
      return (
        <>
          <Header name={row.who?.name ?? null} title={row.who?.name ?? 'Not rated yet'} dashed onClose={onClose} />
          <T>{row.who ? `${row.who.name} hasn't rated this yet.` : "Nobody has rated this yet."}</T>
        </>
      );
    case 'hidden':
      return (
        <>
          <Header name={null} title={`${row.count === 1 ? '1 person has' : `${row.count} people have`} shared what they thought`} onClose={onClose} />
          <T>Rate it to see what they said.</T>
          <T v="small" soft>
            In this club, everyone gives their own take before seeing the others'.
          </T>
          <Button label="Rate it" onPress={onOpen} />
        </>
      );
    case 'group':
      return (
        <>
          <Header name={null} title={`${row.raters.length} people rated this`} average={row.average} onClose={onClose} />
          <View style={{ gap: space.md }}>
            {row.raters.map((r) => (
              <Rater key={r.who.id} rater={r} />
            ))}
          </View>
          <Button label={`Open ${kindNoun(h.album.kind)}`} onPress={onOpen} />
        </>
      );
  }
}

/** Their note and favorite tracks, when they left any. */
function Said({ review }: { review: ShelfReview }) {
  const c = useColors();
  return (
    <>
      {review.note ? (
        <View style={{ padding: space.md, borderRadius: radius.md, backgroundColor: c.fill }}>
          <T>{review.note}</T>
        </View>
      ) : null}
      {review.favoriteTracks.length > 0 ? (
        <View style={{ gap: 2 }}>
          <T level={3} v="label">Favorite tracks</T>
          {review.favoriteTracks.map((t) => (
            <T key={t}>{t}</T>
          ))}
        </View>
      ) : null}
    </>
  );
}

function Rater({ rater }: { rater: TileRater }) {
  const c = useColors();
  return (
    <Row style={{ alignItems: 'flex-start' }}>
      <PersonDot name={rater.who.name} look={rater.who.avatar} size={28} />
      <View style={{ flex: 1, gap: 2 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T style={{ flexShrink: 1 }}>{rater.who.name}</T>
          <Stars value={rater.rating} size={12} color={c.starOther} who={rater.who.name} />
        </Row>
        {rater.review.note ? (
          <T v="small" soft numberOfLines={3}>
            {rater.review.note}
          </T>
        ) : null}
      </View>
    </Row>
  );
}
