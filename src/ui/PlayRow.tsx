/** Playing a pick: a record with the play button on its label (a cassette or a TV for what goes on those), and beside it the ways to open it, a row each, together in one panel. */
import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Animated, Easing, Platform, Pressable, View } from 'react-native';
import { openLink } from '../lib/open';
import { DECK_NAMES, type PickPlay } from '../lib/pickPlay';
import { useReduceMotion } from '../lib/useReduceMotion';
import type { Album, Me } from '../../shared/types';
import { ownPlace } from './Album';
import { Record } from './AlbumArt';
import { DeckPicture } from './DeckPicture';
import { Icon } from './Icon';
import { AddToUpNext } from './AddToUpNext';
import { Button, T, tap } from './kit';
import { PanelRow } from './PanelRow';
import { radius, space, useColors } from './theme';

export const DISC = 84;
const LABEL = 40;
/** One turn, at the speed an LP plays. */
const TURN_MS = 1800;

/** The record, turning while it plays. All of it is the button. While it's on the record player it opens that rather than pausing, so it has no pause on it. */
function PlayRecord({ play }: { play: PickPlay }) {
  const c = useColors();
  const still = useReduceMotion();
  const turn = useRef(new Animated.Value(0)).current;
  const open = !!play.deck && play.playing;
  useEffect(() => {
    if (!play.playing || still !== false) return;
    turn.setValue(0);
    const spin = Animated.loop(Animated.timing(turn, { toValue: 1, duration: TURN_MS, easing: Easing.linear, useNativeDriver: Platform.OS !== 'web' }));
    spin.start();
    return () => spin.stop();
  }, [play.playing, still, turn]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={play.label}
      aria-busy={!!play.busy}
      onPress={() => {
        tap();
        play.press();
      }}
      style={({ pressed }) => ({ width: DISC, height: DISC, borderRadius: DISC / 2, opacity: pressed ? 0.8 : 1 })}
    >
      <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
        <Record size={DISC} hole={open} />
      </Animated.View>
      {open ? null : (
        <View style={{ position: 'absolute', left: (DISC - LABEL) / 2, top: (DISC - LABEL) / 2, width: LABEL, height: LABEL, borderRadius: LABEL / 2, backgroundColor: c.recordLabel, alignItems: 'center', justifyContent: 'center' }}>
          {play.busy ? <ActivityIndicator size="small" color={c.onRecordLabel} /> : <Icon name={play.playing ? 'pause' : 'play'} size={22} color={c.onRecordLabel} fill={c.onRecordLabel} />}
        </View>
      )}
    </Pressable>
  );
}

/** `play` is null for a pick that can't play here, which leaves only the button that opens it. */
export function PlayRow({ album, me, play }: { album: Pick<Album, 'kind' | 'title' | 'artist' | 'links'>; me: Pick<Me, 'service' | 'podcastService'>; play: PickPlay | null }) {
  const c = useColors();
  if (!play) return <OwnPlace album={album} me={me} button />;
  const { deck, open } = play;
  const own = ownPlace(album, me);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.lg, paddingLeft: space.md, borderRadius: radius.md, backgroundColor: c.fill }}>
      <View style={{ paddingVertical: space.sm }}>{deck === 'tape' || deck === 'tv' ? <DeckPicture play={play} deck={deck} /> : <PlayRecord play={play} />}</View>
      <View style={{ flex: 1, alignSelf: 'stretch' }}>
        {deck && open ? <PanelRow label={`Open the ${DECK_NAMES[deck]}`} icon="chevronRight" line={false} role="button" onPress={open} /> : null}
        <PanelRow label={own.label} hint={own.hint} icon="external" line={!!(deck && open)} role="link" onPress={() => void openLink(own.url)} />
        {own.original ? <PanelRow label="Original link" icon="external" line role="link" onPress={() => void openLink(own.original!)} /> : null}
        <AddToUpNext panel />
      </View>
    </View>
  );
}

/** Opening it in the person's own service: a big button where that's the way to hear it, an underlined link under a player that's showing. */
export function OwnPlace({ album, me, button }: { album: Pick<Album, 'kind' | 'title' | 'artist' | 'links'>; me: Pick<Me, 'service' | 'podcastService'>; button?: boolean }) {
  const own = ownPlace(album, me);
  return (
    <View style={{ gap: button ? space.md : 0, alignItems: button ? 'stretch' : 'flex-start' }}>
      {button ? <Button label={own.label} icon="play" onPress={() => void openLink(own.url)} /> : <TextLink label={own.label} onPress={() => void openLink(own.url)} />}
      {own.hint ? (
        <T v="small" soft>
          {own.hint}
        </T>
      ) : null}
      {own.original ? <TextLink label="Original link" onPress={() => void openLink(own.original!)} /> : null}
      <AddToUpNext />
    </View>
  );
}

/** A link out of the app as underlined words, tall enough to tap. */
function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => ({ minHeight: 40, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <T style={{ textDecorationLine: 'underline' }}>{label}</T>
    </Pressable>
  );
}
