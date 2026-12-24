/**
 * The record player: an album that plays in the app, on a deck in its own colors. Under it, the songs
 * of the side that's up, and once the last side has played, a place to rate it (Play.tsx opens it).
 */
import React from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { artworkAt } from '../../shared/appleMusic';
import { formatClock } from '../../shared/embed';
import { nextSide, sideName, songAt } from '../../shared/turntable';
import type { RecDetail } from '../../shared/types';
import { type DeckSource, useDeckSource } from '../lib/deckSource';
import { Row, T, tap } from '../ui/kit';
import { radius, space, useColors, useIsWide } from '../ui/theme';
import { DECK, Turntable } from '../ui/turntable/Turntable';
import { type Deck, useDeck } from '../ui/turntable/useDeck';
import { Finished, NotHere, Page, type PlayerProps } from './PlayParts';

/** The most the deck is drawn at, on a big screen. */
const BIGGEST = 1.25;

export function RecordPlayer({ rec, me, start, onRated }: PlayerProps) {
  const source = useDeckSource(rec.id, rec.album, me);
  return source ? <OnDeck rec={rec} source={source} start={start} onRated={onRated} /> : <NotHere rec={rec} />;
}

function OnDeck({ rec, source, start, onRated }: Omit<PlayerProps, 'me'> & { source: DeckSource }) {
  const { album } = rec;
  const deck = useDeck(source, start);
  const { sides } = source;
  const side = sides[deck.side] ?? sides[0];
  const wide = useIsWide();
  const room = useWindowDimensions().width - space.lg * 2;
  const k = Math.min(BIGGEST, room / DECK.width);
  const back = !!side && sides.findIndex((s) => s.disc === side.disc) !== deck.side;

  const at = deck.held?.t ?? deck.t;
  const song = songAt(side, at);
  const titleOf = (index: number) => album.tracks[index].title;
  const into = formatClock(at - song.at);
  const aimText = !deck.held
    ? null
    : deck.held.t === null
      ? { title: 'Let go to stop', from: '' }
      : { title: titleOf(song.index), from: deck.held.caught === null ? `from ${into}` : 'from the start' };
  const needleText = deck.on || deck.t > 0 ? `${titleOf(song.index)}, ${into}${deck.on ? '' : ', paused'}` : 'On its rest';
  const step = (by: 1 | -1) => {
    const i = side.songs.indexOf(song) + by;
    if (i < side.songs.length) deck.playAt(side.songs[Math.max(0, i)].at);
  };

  const turntable = (
    <View style={{ alignItems: 'center' }}>
      <Turntable deck={deck} side={side} back={back} art={artworkAt(album.artworkUrl, 300) ?? album.artworkUrl} k={k} aimText={aimText} needleText={needleText} onStep={step} />
    </View>
  );
  const under = deck.ended ? <Finished rec={rec} onRated={onRated} /> : <SideSongs rec={rec} deck={deck} source={source} />;
  return (
    <Page title={album.title} artist={album.artist} close="Close the record player">
      {wide ? (
        <Row gap={space.xxl} style={{ alignItems: 'flex-start' }}>
          {turntable}
          <View style={{ flex: 1 }}>{under}</View>
        </Row>
      ) : (
        <>
          {turntable}
          {under}
        </>
      )}
    </Page>
  );
}

/** The songs on the side that's up. Tapping one carries the needle to it. */
function SideSongs({ rec, deck, source }: { rec: RecDetail; deck: Deck; source: DeckSource }) {
  const c = useColors();
  const { sides } = source;
  const side = sides[deck.side] ?? sides[0];
  const { tracks } = rec.album;
  const next = nextSide(sides, deck.side);
  // While the arm is held, the song it would play; otherwise the one it's on.
  const at = deck.held ? deck.held.t : deck.on || deck.t > 0 ? deck.t : null;
  const current = at === null ? null : songAt(side, at);
  return (
    <View style={{ gap: space.sm }}>
      {sides.length > 1 ? (
        <Row style={{ justifyContent: 'space-between' }}>
          <T v="section" level={2}>
            Side {sideName(deck.side)}
          </T>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              tap();
              deck.turnOver();
            }}
            style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}
          >
            <T style={{ textDecorationLine: 'underline' }}>{sides[next].disc === side.disc ? `Flip to side ${sideName(next)}` : `Put on side ${sideName(next)}`}</T>
          </Pressable>
        </Row>
      ) : null}
      <View style={{ marginHorizontal: -space.md }}>
        {side.songs.map((s) => {
          const t = tracks[s.index];
          const here = s === current;
          const now = here && !deck.held;
          const length = t.ms ? formatClock(t.ms / 1000) : '';
          const into = formatClock(deck.t - s.at);
          return (
            <Pressable
              key={s.index}
              accessibilityRole="button"
              accessibilityLabel={`Play ${t.title}`}
              accessibilityState={{ selected: now }}
              onPress={() => {
                tap();
                deck.playAt(s.at);
              }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 46, paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.md, overflow: 'hidden', backgroundColor: here ? c.fill : undefined, opacity: pressed ? 0.7 : 1 })}
            >
              <T v="small" soft style={{ width: 22, fontVariant: ['tabular-nums'] }}>
                {t.number}
              </T>
              <T v="track" numberOfLines={2} style={{ flex: 1 }}>
                {t.title}
              </T>
              <T v="small" soft style={{ fontVariant: ['tabular-nums'] }}>
                {now ? (length ? `${into} of ${length}` : into) : length}
              </T>
              {now ? <View style={{ position: 'absolute', left: 0, bottom: 0, height: 3, width: `${Math.min(1, Math.max(0, (deck.t - s.at) / s.length)) * 100}%`, backgroundColor: c.titleMark }} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
