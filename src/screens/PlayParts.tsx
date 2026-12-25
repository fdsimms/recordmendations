/** What the record player, the tape deck and the TV share: the page around them, and what they ask at the end. */
import { router } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { recPath } from '../../shared/recPath';
import { kindNoun, type Me, type RecDetail } from '../../shared/types';
import { messageOf, patch } from '../lib/api';
import { notify } from '../lib/confirm';
import { invalidate } from '../lib/useApi';
import { Button, IconButton, Row, Screen, T } from '../ui/kit';
import { Stars } from '../ui/Stars';
import { space } from '../ui/theme';

export interface PlayerProps {
  rec: RecDetail;
  me: Me;
  /** Opened by pressing play, so it starts by itself. */
  start: boolean;
  onRated: (d: NonNullable<RecDetail['myDelivery']>) => void;
}

const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

/** The page a pick plays on: a button down out of it, what's playing, and the machine it plays on. */
export function Page({ title, artist, close = 'Close', backdrop, children }: { title?: string; artist?: string; /** What the button is called for screen readers. */ close?: string; backdrop?: React.ReactNode; children: React.ReactNode }) {
  const { top } = useSafeAreaInsets();
  return (
    <Screen wide topInset backdrop={backdrop} contentStyle={{ paddingTop: top + space.sm, gap: space.lg }}>
      {/* As tall before it has a title, so the machine doesn't move when it gets one. */}
      <Row gap={space.sm} style={{ justifyContent: 'space-between', minHeight: 44 }}>
        <IconButton icon="chevronDown" size={28} label={close} onPress={leave} />
        <View style={{ flex: 1, alignItems: 'center' }}>
          {title ? (
            <T v="heading" level={1} numberOfLines={1}>
              {title}
            </T>
          ) : null}
          {artist ? (
            <T v="small" soft numberOfLines={1}>
              {artist}
            </T>
          ) : null}
        </View>
        {/* As wide as the button, so the title is in the middle. */}
        <View style={{ width: 40 }} />
      </Row>
      {children}
    </Screen>
  );
}

/** A pick that none of them can play, reached by an old link or after changing services. */
export function NotHere({ rec }: { rec: RecDetail }) {
  return (
    <Page title={rec.album.title} artist={rec.album.artist}>
      <T>This one doesn't play here. Its own page has another way to play it.</T>
      <Button label={`Go to the ${kindNoun(rec.album.kind)}`} onPress={() => router.dismissTo(recPath(rec.id, 'player'))} />
    </Page>
  );
}

/** What the end asks: a rating, then the rest of your take on the pick's page. */
export function Finished({ rec, onRated }: { rec: RecDetail; onRated: PlayerProps['onRated'] }) {
  const d = rec.myDelivery;
  const [saving, setSaving] = useState(false);
  const over = `That's the whole ${kindNoun(rec.album.kind)}.`;
  const rate = async (rating: number | null) => {
    if (!d || saving) return;
    setSaving(true);
    onRated({ ...d, mine: { ...d.mine, rating }, unsent: true });
    try {
      onRated(await patch<typeof d>(`/deliveries/${d.id}`, { rating }));
      invalidate();
    } catch (e) {
      onRated(d);
      notify("Couldn't save that", messageOf(e));
    } finally {
      setSaving(false);
    }
  };
  if (!d) return <T v="section">{over}</T>;
  return (
    <View style={{ gap: space.lg, alignItems: 'flex-start' }}>
      <T v="section" level={2}>
        {rec.ratings ? `${over} How was it?` : over}
      </T>
      {rec.ratings ? <Stars value={d.mine.rating} size={36} onChange={(n) => void rate(n)} /> : null}
      {d.mine.rating && d.unsent ? (
        <T v="small" soft>
          The club sees your rating once you submit your take.
        </T>
      ) : null}
      <Button label={d.mine.rating || d.mine.note ? 'Go to your take' : 'Write your take'} onPress={() => router.dismissTo(recPath(rec.id, 'take'))} />
    </View>
  );
}
