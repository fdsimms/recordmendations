/**
 * The tape deck: a podcast episode on a cassette. Under it go the words as they're said, for a show
 * that publishes them, and a comment someone pinned to a moment, when the tape gets there. Once it has
 * played, there's a place to rate it (Play.tsx opens it).
 */
import React, { useEffect, useMemo } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { commentAt } from '../../shared/tape';
import { lineAt } from '../../shared/transcript';
import type { Comment, Me, RecDetail } from '../../shared/types';
import { useApi } from '../lib/useApi';
import { useReduceMotion } from '../lib/useReduceMotion';
import { Avatar, Row, T } from '../ui/kit';
import { DECK, TapeDeck } from '../ui/tape/TapeDeck';
import { type Tape, useTape } from '../ui/tape/useTape';
import { cassette, font, radius, space, useIsWide } from '../ui/theme';
import type { TranscriptResponse } from '../ui/Transcript';
import { Finished, Page, type PlayerProps } from './PlayParts';

/** The most the deck is drawn at, on a big screen. */
const BIGGEST = 1.25;

export function TapePlayer({ rec, me, start, url, onRated }: PlayerProps & { url: string }) {
  const { album } = rec;
  const tape = useTape({ recId: rec.id, url, title: album.title, artist: album.artist, artworkUrl: album.artworkUrl }, (album.durationMs ?? 0) / 1000, start);
  const wide = useIsWide();
  const room = useWindowDimensions().width - space.lg * 2;
  const k = Math.min(BIGGEST, room / DECK.width);
  const flags = useMemo(() => rec.comments.flatMap((c) => (c.moment ? [c.moment.at] : [])), [rec.comments]);
  const deck = (
    <View style={{ alignItems: 'center' }}>
      <TapeDeck tape={tape} flags={flags} lines={labelFor(rec, me)} k={k} />
    </View>
  );
  const moving = tape.held || !!tape.winding;
  const under = tape.ended ? (
    <Finished rec={rec} onRated={onRated} />
  ) : (
    <View style={{ gap: space.xl }}>
      {me.showTranscripts ? <Words recId={rec.id} tape={tape} /> : null}
      <Pinned comment={moving ? null : commentAt(rec.comments, tape.t)} />
    </View>
  );
  return (
    <Page title={album.title} artist={album.artist} close="Close the tape deck">
      {wide ? (
        <Row gap={space.xxl} style={{ alignItems: 'flex-start' }}>
          {deck}
          <View style={{ flex: 1 }}>{under}</View>
        </Row>
      ) : (
        <>
          {deck}
          {under}
        </>
      )}
    </Page>
  );
}

/** What the sender wrote on the cassette. On your own pick, what it is. */
function labelFor(rec: RecDetail, me: Me): [string, string] {
  if (rec.from.id === me.id) return [rec.album.title, rec.album.artist];
  return [`For ${me.name}`, rec.note || `From ${rec.from.name}`];
}

/** The line being said and the one after it, from the show's own transcript. */
function Words({ recId, tape }: { recId: string; tape: Tape }) {
  const { data } = useApi<TranscriptResponse>(`/recs/${recId}/transcript`);
  const lines = data?.lines ?? [];
  if (!lines.length || (!tape.on && tape.t === 0)) return null;
  const at = lineAt(lines, tape.t);
  return (
    <View style={{ gap: space.sm }}>
      {lines.slice(Math.max(0, at), Math.max(0, at) + 2).map((l, i) => (
        <T key={l.at} v="note" soft={i > 0 || at < 0}>
          {l.text}
        </T>
      ))}
    </View>
  );
}

/** A comment someone pinned to this moment, coming up as the tape reaches it and going again after. One with nothing typed shows the words it was pinned to. */
function Pinned({ comment }: { comment: Comment | null }) {
  const calm = useReduceMotion() === true;
  const up = useSharedValue(0);
  // Kept while it goes away.
  const [shown, setShown] = React.useState(comment);
  if (comment && comment !== shown) setShown(comment);
  useEffect(() => {
    up.value = withTiming(comment ? 1 : 0, { duration: calm ? 0 : 320, easing: Easing.out(Easing.cubic) });
  }, [comment, calm]);
  const rise = useAnimatedStyle(() => ({ opacity: up.value, transform: [{ translateY: (1 - up.value) * 40 }] }));
  if (!shown) return null;
  return (
    <Animated.View accessibilityLiveRegion="polite" aria-hidden={!comment} accessibilityElementsHidden={!comment} style={[{ gap: space.md, alignItems: 'flex-start' }, rise]}>
      <Row gap={space.sm + 2}>
        <Avatar name={shown.name} look={shown.avatar} size={28} />
        <T style={{ fontFamily: font.semi }}>{shown.name}</T>
      </Row>
      <View style={{ backgroundColor: cassette.flag, borderRadius: radius.md, paddingHorizontal: space.lg, paddingVertical: space.md }}>
        <View style={{ position: 'absolute', left: 9, top: -5, width: 10, height: 10, backgroundColor: cassette.flag, transform: [{ rotate: '45deg' }] }} />
        <T v="note" color={cassette.onFlag} numberOfLines={5}>
          {shown.body || `“${shown.moment?.text ?? ''}”`}
        </T>
      </View>
    </Animated.View>
  );
}
