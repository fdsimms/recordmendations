/**
 * The record player: a pick that plays in the app, on a deck in its album's colors. Under it, the
 * songs of the side that's up (or an episode's own controls), and once the last side has played,
 * a place to rate it. Opened by pressing play on a pick (usePickPlay) unless it's off in Settings.
 */
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { artworkAt } from '../../shared/appleMusic';
import { formatClock } from '../../shared/embed';
import { recPath } from '../../shared/recPath';
import { nextSide, sideName, songAt } from '../../shared/turntable';
import { kindNoun, type Me, type RecDetail } from '../../shared/types';
import { messageOf, patch } from '../lib/api';
import { notify } from '../lib/confirm';
import { type DeckSource, useDeckSource } from '../lib/deckSource';
import { usePlayer } from '../lib/player';
import { useMe } from '../lib/session';
import { invalidate, useApi } from '../lib/useApi';
import { wrapOn } from '../lib/wrapped';
import { AlbumTheme, rememberedColors, statusBarOver, useAlbumColors, usePageLook } from '../ui/AlbumTheme';
import { SkipButton, SpeedButton } from '../ui/EpisodeControls';
import { Button, ErrorNote, IconButton, Loading, Row, Screen, T, tap } from '../ui/kit';
import { Scrubber } from '../ui/Scrubber';
import { Stars } from '../ui/Stars';
import { radius, space, useColors, useIsWide } from '../ui/theme';
import { DECK, Turntable } from '../ui/turntable/Turntable';
import { type Deck, useDeck } from '../ui/turntable/useDeck';

/** The most the deck is drawn at, on a big screen. */
const BIGGEST = 1.25;
const BACK = 15;
const FORWARD = 30;

export function RecordPlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { data, error, reload, setData } = useApi<RecDetail>(`/recs/${id}`);
  const wrapped = !!data?.myDelivery && !!wrapOn(data.myDelivery);
  const colors = useAlbumColors(wrapped ? null : data ? data.album.coverColors : rememberedColors(id));
  usePageLook(colors, colors && statusBarOver(null, colors, true));
  // A pick that hasn't been opened is opened on its own page first.
  if (wrapped) return <Redirect href={recPath(id)} />;
  return (
    <AlbumTheme colors={colors}>
      {data ? <Player rec={data} me={me} onRated={(d) => setData({ ...data, myDelivery: d })} /> : <Page>{error ? <ErrorNote message={error} onRetry={reload} /> : <Loading />}</Page>}
    </AlbumTheme>
  );
}

const close = () => (router.canGoBack() ? router.back() : router.replace('/'));

function Page({ title, artist, children }: { title?: string; artist?: string; children: React.ReactNode }) {
  const { top } = useSafeAreaInsets();
  return (
    <Screen wide contentStyle={{ paddingTop: top + space.sm, gap: space.lg }}>
      <Row gap={space.sm} style={{ justifyContent: 'space-between' }}>
        <IconButton icon="chevronDown" size={28} label="Close the record player" onPress={close} />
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

interface PlayerProps {
  rec: RecDetail;
  me: Me;
  onRated: (d: NonNullable<RecDetail['myDelivery']>) => void;
}

function Player({ rec, me, onRated }: PlayerProps) {
  const source = useDeckSource(rec.id, rec.album, me);
  if (!source) {
    return (
      <Page title={rec.album.title} artist={rec.album.artist}>
        <T>This one doesn't play on the record player. Its own page has another way to hear it.</T>
        <Button label={`Go to the ${kindNoun(rec.album.kind)}`} onPress={() => router.dismissTo(recPath(rec.id, 'player'))} />
      </Page>
    );
  }
  return <OnDeck rec={rec} me={me} onRated={onRated} source={source} />;
}

function OnDeck({ rec, source, onRated }: PlayerProps & { source: DeckSource }) {
  const { start } = useLocalSearchParams<{ start?: string }>();
  const { album } = rec;
  const deck = useDeck(source, start === '1');
  const { sides } = source;
  const side = sides[deck.side] ?? sides[0];
  const episode = album.kind === 'episode';
  const wide = useIsWide();
  const room = useWindowDimensions().width - space.lg * 2;
  const k = Math.min(BIGGEST, room / DECK.width);
  const back = !!side && sides.findIndex((s) => s.disc === side.disc) !== deck.side;

  const at = deck.held?.t ?? deck.t;
  const song = songAt(side, at);
  const titleOf = (index: number) => (episode ? album.title : album.tracks[index].title);
  const into = formatClock(at - song.at);
  const aimText = !deck.held
    ? null
    : deck.held.t === null
      ? { title: 'Let go to stop', from: '' }
      : { title: titleOf(song.index), from: deck.held.caught === null ? `from ${into}` : 'from the start' };
  const needleText = deck.on || deck.t > 0 ? `${titleOf(song.index)}, ${into}${deck.on ? '' : ', paused'}` : 'On its rest';
  const step = (by: 1 | -1) => {
    if (episode) return deck.playAt(Math.max(0, Math.min(side.length - 1, deck.t + (by > 0 ? FORWARD : -BACK))));
    const i = side.songs.indexOf(song) + by;
    if (i < side.songs.length) deck.playAt(side.songs[Math.max(0, i)].at);
  };

  const turntable = (
    <View style={{ alignItems: 'center' }}>
      <Turntable deck={deck} side={side} back={back} art={artworkAt(album.artworkUrl, 300) ?? album.artworkUrl} k={k} aimText={aimText} needleText={needleText} onStep={step} />
    </View>
  );
  const under = deck.ended ? <Finished rec={rec} onRated={onRated} /> : episode ? <EpisodePlace deck={deck} length={side.length} loaded={!!source.now} /> : <SideSongs rec={rec} deck={deck} source={source} />;
  return (
    <Page title={album.title} artist={album.artist}>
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

/** An episode is one long groove, so it keeps the controls for moving a little: the arm moves minutes at a time. */
function EpisodePlace({ deck, length, loaded }: { deck: Deck; length: number; loaded: boolean }) {
  const p = usePlayer();
  const to = (t: number) => {
    const at = Math.max(0, Math.min(length - 1, t));
    // Moving what's already on needs no needle lifted: the arm follows it.
    if (loaded) p.seek(at);
    else deck.playAt(at);
  };
  return (
    <View style={{ gap: space.sm }}>
      <Scrubber position={deck.held?.t ?? deck.t} duration={length} onSeek={to} />
      <Row gap={space.xl} style={{ justifyContent: 'center' }}>
        <SkipButton label="Back 15 seconds" text="-15" onPress={() => to(deck.t - BACK)} />
        <SpeedButton />
        <SkipButton label="Forward 30 seconds" text="+30" onPress={() => to(deck.t + FORWARD)} />
      </Row>
    </View>
  );
}

/** What the end of the last side asks: a rating, then the rest of your take on the pick's page. */
function Finished({ rec, onRated }: { rec: RecDetail; onRated: PlayerProps['onRated'] }) {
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
