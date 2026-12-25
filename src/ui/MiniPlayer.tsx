/**
 * The bar above the tab bar while an episode is playing or paused in our own player: tap it to open
 * the episode, the button to pause or play, and jumps back 15 and forward 30 seconds. It goes away when the episode ends. It shows on every
 * screen, the episode's own and the tape deck included (PlayerBars.tsx). Embedded players are web pages and have no bar.
 * `MiniBar` is the bar itself, which an album playing through Apple Music uses too (AppleMiniPlayer.tsx), and
 * the next pick when nothing is on (ReadyBar.tsx). With more in Up next, a line on top says what's next.
 */
import { router, usePathname, useSegments } from 'expo-router';
import { Image } from 'expo-image';
import React from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { recPath } from '../../shared/recPath';
import { MINI_PLAYER_HEIGHT, NEXT_LINE_HEIGHT, useBar, usePlayer } from '../lib/player';
import { UP_NEXT_PATH } from '../lib/upNext';
import { Icon, type IconName } from './Icon';
import { T, tap } from './kit';
import { radius, space, useColors } from './theme';
import { reach, Touch } from './Touch';

/** The iPhone tab bar's height above the safe area. */
const TAB_BAR = 49;

/** A button beside the play button: an icon for a song skip, or short text ("-15") for a jump in seconds. */
export interface MiniSkip {
  label: string;
  onPress: () => void;
  icon?: IconName;
  text?: string;
}

export interface MiniBarProps {
  title: string;
  artist: string;
  artworkUrl: string | null;
  /** What a screen reader calls tapping the bar, where the title isn't what it opens. */
  openLabel?: string;
  playing: boolean;
  /** 0 to 1 along the thin line at the bottom. */
  fraction: number;
  onOpen: () => void;
  onToggle: () => void;
  /** It's on its way, so there's nothing to press yet. */
  busy?: boolean;
  /** Go back and go forward, either side of the play button. */
  back?: MiniSkip;
  forward?: MiniSkip;
  /** The close button, shown only while paused. */
  onClose?: () => void;
  closeLabel?: string;
}

/** What's next, on top of the bar. It opens the list. */
function NextLine({ title }: { title: string }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Next: ${title}. Open Up next`}
      onPress={() => {
        tap();
        router.push(UP_NEXT_PATH);
      }}
      style={({ pressed }) => ({ height: NEXT_LINE_HEIGHT, flexDirection: 'row', alignItems: 'center', gap: space.sm + 2, paddingLeft: space.md, paddingRight: space.md + 2, backgroundColor: c.fill, opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name="queue" size={18} color={c.inkSoft} />
      <T v="small" numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
        <T v="small" soft>
          Next:{' '}
        </T>
        {title}
      </T>
      <Icon name="chevronUp" size={18} color={c.inkSoft} />
    </Pressable>
  );
}

export function MiniBar({ title, artist, artworkUrl, openLabel, playing, fraction, onOpen, onToggle, busy, back, forward, onClose, closeLabel = 'Close player' }: MiniBarProps) {
  const c = useColors();
  const [next] = useBar().next;
  const insets = useSafeAreaInsets();
  const inTabs = useSegments()[0] === '(tabs)';
  // On the phone the tabs run along the bottom; on the web they are at the top.
  const bottom = insets.bottom + (Platform.OS === 'ios' && inTabs ? TAB_BAR : 0) + space.sm;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom, alignItems: 'center', paddingHorizontal: space.sm }}>
      <View style={{ width: '100%', maxWidth: 620, height: MINI_PLAYER_HEIGHT + (next ? NEXT_LINE_HEIGHT : 0), borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: 'hidden', boxShadow: c.float }}>
        {next ? <NextLine title={next.title} /> : null}
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingLeft: space.sm, paddingRight: space.sm }}>
          <Pressable accessibilityRole="button" accessibilityLabel={openLabel ?? `Open ${title}`} onPress={onOpen} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minWidth: 0 }}>
            <View style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: c.fill, overflow: 'hidden' }}>
              {artworkUrl ? <Image source={{ uri: artworkUrl }} style={{ width: 44, height: 44 }} contentFit="cover" /> : null}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="small" numberOfLines={1} style={{ fontWeight: '600' }}>
                {title}
              </T>
              <T v="small" soft numberOfLines={1}>
                {artist}
              </T>
            </View>
          </Pressable>
          {playing || busy || !onClose ? null : (
            <Touch accessibilityRole="button" accessibilityLabel={closeLabel} hitSlop={reach(26)} onPress={onClose} style={{ padding: space.xs }}>
              <Icon name="close" size={18} color={c.inkSoft} />
            </Touch>
          )}
          {back ? <SkipButton skip={back} /> : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={busy ? 'Starting' : playing ? 'Pause' : 'Play'}
            disabled={busy}
            onPress={() => {
              tap();
              onToggle();
            }}
            style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
          >
            {busy ? <ActivityIndicator size="small" color={c.onPrimary} /> : <Icon name={playing ? 'pause' : 'play'} size={18} color={c.onPrimary} fill={c.onPrimary} />}
          </Pressable>
          {forward ? <SkipButton skip={forward} /> : null}
        </View>
        <View style={{ height: 3, backgroundColor: c.border }}>
          <View style={{ width: `${Math.min(1, Math.max(0, fraction)) * 100}%`, height: 3, backgroundColor: c.accent }} />
        </View>
      </View>
    </View>
  );
}

function SkipButton({ skip }: { skip: MiniSkip }) {
  const c = useColors();
  return (
    <Touch
      accessibilityRole="button"
      accessibilityLabel={skip.label}
      hitSlop={reach(36, 44)}
      onPress={() => {
        tap();
        skip.onPress();
      }}
      style={({ pressed }) => ({ width: 36, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      {skip.icon ? (
        <Icon name={skip.icon} size={20} color={c.ink} fill={c.ink} />
      ) : (
        <T v="small" style={{ fontWeight: '600' }}>
          {skip.text}
        </T>
      )}
    </Touch>
  );
}

/** What tapping a bar does: to the pick's page, unless that's where you are. From a player it closes it on the way. */
export function openPick(recId: string, path: string) {
  if (path === `/rec/${recId}`) return;
  if (path.startsWith('/play/')) router.dismissTo(recPath(recId, 'player'));
  else router.push(`/rec/${recId}`);
}

export function MiniPlayer() {
  const p = usePlayer();
  const path = usePathname();
  const t = p.track;
  if (!t) return null;
  const fraction = p.duration > 0 ? p.position / p.duration : 0;
  return <MiniBar title={t.title} artist={t.artist} artworkUrl={t.artworkUrl} playing={p.playing} fraction={fraction} onOpen={() => openPick(t.recId, path)} onToggle={p.toggle} back={{ label: 'Back 15 seconds', text: '-15', onPress: () => p.skip(-15) }} forward={{ label: 'Forward 30 seconds', text: '+30', onPress: () => p.skip(30) }} onClose={p.stop} />;
}
