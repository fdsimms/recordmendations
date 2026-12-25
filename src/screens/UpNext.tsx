/**
 * Up next: what's on, what comes after it, and what has just played. It opens from the line on top of the
 * bar, and from "In Up next" on a pick's page. Tap one to play it now, drag it by its handle to move it, and
 * cross it out to remove it.
 */
import { router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Animated, type GestureResponderEvent, Pressable, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { recPath } from '../../shared/recPath';
import type { RecDetail } from '../../shared/types';
import { type PlayedPick, type UpNextPick, waitingLine } from '../../shared/upNext';
import { pauseAppleMusic, resumeAppleMusic, useApplePlayer } from '../lib/appleMusic';
import { useAppleNowPlaying } from '../lib/appleNowPlaying';
import { useBar, usePlayer } from '../lib/player';
import { useUpNextActions } from '../lib/upNext';
import { useUpNext } from '../lib/upNextStore';
import { useApi } from '../lib/useApi';
import { AlbumArt } from '../ui/AlbumArt';
import { usePageLook } from '../ui/AlbumTheme';
import { CloseButton } from '../ui/CloseButton';
import { Icon } from '../ui/Icon';
import { Button, IconButton, Row, Screen, T, tap } from '../ui/kit';
import { Stars } from '../ui/Stars';
import { radius, space, useColors } from '../ui/theme';
import { reach, Touch } from '../ui/Touch';

export function UpNextScreen() {
  const { next } = useBar();
  const { played } = useUpNext();
  const { clear } = useUpNextActions();
  usePageLook(null, null);
  return (
    <Screen contentStyle={{ gap: space.xl }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T v="title" level={1}>
          Up next
        </T>
        <CloseButton />
      </Row>
      <OnNow />
      <View>
        <Row style={{ justifyContent: 'space-between', minHeight: 44 }}>
          <T v="label" level={2}>
            Next
          </T>
          {next.length ? (
            <Touch accessibilityRole="button" accessibilityLabel="Clear what's next" onPress={clear} hitSlop={reach(44, 20)}>
              <T v="small" style={{ textDecorationLine: 'underline' }}>
                Clear
              </T>
            </Touch>
          ) : null}
        </Row>
        {next.length ? <Rows picks={next} /> : <T soft>Nothing plays after this. Add a pick from its page, or from Still to listen on Today.</T>}
      </View>
      {played.length ? (
        <View style={{ gap: space.md }}>
          <T v="label" level={2}>
            Just played
          </T>
          {played.map((p) => (
            <Played key={p.recId} pick={p} />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}

// ==== What's on ====

function OnNow() {
  const c = useColors();
  const { on, starting, ready } = useBar();
  const episode = usePlayer();
  const apple = useApplePlayer(useAppleNowPlaying()?.albumId ?? null);
  const { start, remove, wayOf } = useUpNextActions();
  const pick = on ?? ready;
  if (!pick) return null;
  const playing = episode.track ? episode.playing : !!apple?.playing;
  const way = ready && wayOf(ready);
  const toggle = () => {
    if (ready) void start(ready, true);
    else if (episode.track) episode.toggle();
    else if (playing) pauseAppleMusic();
    else void resumeAppleMusic().catch(() => undefined);
  };
  return (
    <View style={{ gap: space.md }}>
      <T v="label" level={2}>
        {ready ? 'Your turn to press play' : starting ? 'Starting' : playing ? 'Now playing' : 'Paused'}
      </T>
      <Row>
        <AlbumArt uri={pick.artworkUrl} size={64} radius={8} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="heading" numberOfLines={2}>
            {pick.title}
          </T>
          <T v="small" soft numberOfLines={1}>
            {way ? waitingLine(way, pick.artist) : pick.artist}
          </T>
        </View>
        {ready ? <IconButton icon="close" size={18} color={c.inkSoft} label={`Remove ${pick.title}`} onPress={() => remove(ready.recId)} /> : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={starting ? 'Starting' : playing ? 'Pause' : 'Play'}
          disabled={!!starting}
          onPress={() => {
            tap();
            toggle();
          }}
          style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed || starting ? 0.7 : 1 })}
        >
          <Icon name={playing ? 'pause' : 'play'} size={18} color={c.onPrimary} fill={c.onPrimary} />
        </Pressable>
      </Row>
    </View>
  );
}

// ==== What's next ====

/** The rows, and the one being dragged. It swaps places as it passes the middle of the row beside it, however tall that is. */
function Rows({ picks }: { picks: UpNextPick[] }) {
  const { move } = useUpNextActions();
  const [held, setHeld] = useState<string | null>(null);
  const shift = useRef(new Animated.Value(0)).current;
  const heights = useRef(new Map<string, number>()).current;
  /** How far it had been dragged when it last changed places. */
  const from = useRef(0);
  const live = useRef({ picks, move });
  live.current = { picks, move };

  const drag = (id: string, dy: number) => {
    const { picks: now, move: moveBy } = live.current;
    const at = now.findIndex((p) => p.recId === id);
    if (at < 0) return;
    let off = dy - from.current;
    const way = off > 0 ? 1 : -1;
    // A quick drag can pass several rows before it's heard from again.
    let by = 0;
    for (;;) {
      const tall = heights.get(now[at + by + way]?.recId ?? '');
      if (!tall || off * way <= tall / 2) break;
      off -= way * tall;
      by += way;
    }
    from.current = dy - off;
    shift.setValue(off);
    if (!by) return;
    tap();
    moveBy(id, by);
  };

  return (
    <GestureHandlerRootView style={{ flex: undefined }}>
      {picks.map((p, i) => (
        <Animated.View key={p.recId} onLayout={(e) => heights.set(p.recId, e.nativeEvent.layout.height)} style={{ zIndex: held === p.recId ? 1 : 0, transform: [{ translateY: held === p.recId ? shift : 0 }] }}>
          <NextRow
            pick={p}
            place={{ at: i + 1, of: picks.length }}
            held={held === p.recId}
            onGrab={() => {
              tap();
              from.current = 0;
              shift.setValue(0);
              setHeld(p.recId);
            }}
            onDrag={(dy) => drag(p.recId, dy)}
            onDrop={() => setHeld(null)}
          />
        </Animated.View>
      ))}
    </GestureHandlerRootView>
  );
}

function NextRow({ pick, place, held, onGrab, onDrag, onDrop }: { pick: UpNextPick; place: { at: number; of: number }; held: boolean; onGrab: () => void; onDrag: (dy: number) => void; onDrop: () => void }) {
  const c = useColors();
  const { start, remove, move, wayOf } = useUpNextActions();
  const waits = wayOf(pick).by === 'you';
  // Held from the first touch, so the page doesn't take the finger for a scroll.
  const gesture = Gesture.Pan()
    .minDistance(0)
    .runOnJS(true)
    .onStart(onGrab)
    .onUpdate((e) => onDrag(e.translationY))
    .onFinalize(onDrop);
  const step = (by: number) => {
    tap();
    move(pick.recId, by);
  };
  return (
    <View style={{ marginHorizontal: -space.sm, paddingLeft: space.sm, paddingVertical: space.sm, flexDirection: 'row', alignItems: 'center', borderRadius: radius.md, backgroundColor: held ? c.surface : 'transparent', boxShadow: held ? c.float : undefined }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Play ${pick.title} now`}
        onPress={() => {
          tap();
          void start(pick, true);
        }}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: space.md, opacity: pressed ? 0.7 : 1 })}
      >
        <AlbumArt uri={pick.artworkUrl} size={56} radius={8} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <T v="track" numberOfLines={2}>
            {pick.title}
          </T>
          <T v="small" soft numberOfLines={1}>
            {pick.artist}
          </T>
          {waits ? (
            <T v="small" color={c.accent}>
              Waits for you to press play
            </T>
          ) : null}
        </View>
      </Pressable>
      <Touch accessibilityRole="button" accessibilityLabel={`Remove ${pick.title}`} onPress={() => remove(pick.recId)} style={({ pressed }) => ({ width: 44, height: 56, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <Icon name="close" size={18} color={c.inkSoft} />
      </Touch>
      <GestureDetector gesture={gesture} touchAction="none">
        <View
          accessible
          // Swiping up or down on it moves it with VoiceOver. As a "button" the web would also let go of the mouse as soon as it left the handle.
          accessibilityRole="adjustable"
          accessibilityLabel={`Move ${pick.title}`}
          accessibilityValue={{ min: 1, max: place.of, now: place.at, text: `${place.at} of ${place.of}` }}
          accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
          onAccessibilityAction={(e) => step(e.nativeEvent.actionName === 'increment' ? -1 : 1)}
          // On the web, the arrow keys.
          {...({ tabIndex: 0, onKeyDown: onArrow(step) } as object)}
          style={{ width: 44, height: 56, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="grip" size={22} color={c.inkFaint} />
        </View>
      </GestureDetector>
    </View>
  );
}

const onArrow = (step: (by: number) => void) => (e: GestureResponderEvent & { key?: string }) => {
  const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
  if (!by) return;
  e.preventDefault();
  step(by);
};

// ==== What has played ====

/** One that has played, with a way to rate it, or the stars they gave it. */
function Played({ pick }: { pick: PlayedPick }) {
  const { data } = useApi<RecDetail>(`/recs/${pick.recId}`);
  const mine = data?.myDelivery?.mine;
  const rated = data?.ratings ? !!mine?.rating : !!mine?.reviewedAt;
  return (
    <Row>
      <AlbumArt uri={pick.artworkUrl} size={56} radius={8} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T v="track" numberOfLines={2}>
          {pick.title}
        </T>
        <T v="small" soft numberOfLines={1}>
          {pick.artist}
        </T>
        {mine?.rating ? <Stars value={mine.rating} size={14} /> : null}
      </View>
      {mine && !rated ? <Button small kind="secondary" label={data.ratings ? 'Rate it' : 'Write your take'} accessibilityLabel={`${data.ratings ? 'Rate' : 'Write your take on'} ${pick.title}`} onPress={() => router.dismissTo(recPath(pick.recId, 'take'))} /> : null}
    </Row>
  );
}
