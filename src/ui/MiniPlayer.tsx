/**
 * The bar above the tab bar while an episode is playing or paused in our own player: tap it to open
 * the episode, the button to pause or play. It goes away when the episode ends. Hidden on the
 * episode's own screen, which has the full player. Embedded players are web pages and have no bar.
 */
import { router, usePathname, useSegments } from 'expo-router';
import { Image } from 'expo-image';
import React from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MINI_PLAYER_HEIGHT, usePlayer } from '../lib/player';
import { Icon } from './Icon';
import { T, tap } from './kit';
import { radius, space, useColors } from './theme';

/** The iPhone tab bar's height above the safe area. */
const TAB_BAR = 49;

export function MiniPlayer() {
  const p = usePlayer();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const inTabs = useSegments()[0] === '(tabs)';
  const t = p.track;
  if (!t || path === `/rec/${t.recId}`) return null;
  // On the phone the tabs run along the bottom; on the web they are at the top.
  const bottom = insets.bottom + (Platform.OS === 'ios' && inTabs ? TAB_BAR : 0) + space.sm;
  const fraction = p.duration > 0 ? Math.min(1, p.position / p.duration) : 0;
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, bottom, alignItems: 'center', paddingHorizontal: space.sm }}>
      <View style={{ width: '100%', maxWidth: 620, height: MINI_PLAYER_HEIGHT, borderRadius: radius.md, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, overflow: 'hidden', boxShadow: c.float }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingLeft: space.sm, paddingRight: space.sm }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${t.title}`}
            onPress={() => router.push(`/rec/${t.recId}`)}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.md, minWidth: 0 }}
          >
            <View style={{ width: 44, height: 44, borderRadius: 8, backgroundColor: c.fill, overflow: 'hidden' }}>
              {t.artworkUrl ? <Image source={{ uri: t.artworkUrl }} style={{ width: 44, height: 44 }} contentFit="cover" /> : null}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T v="small" numberOfLines={1} style={{ fontWeight: '600' }}>
                {t.title}
              </T>
              <T v="small" soft numberOfLines={1}>
                {t.artist}
              </T>
            </View>
          </Pressable>
          {p.playing ? null : (
            <Pressable accessibilityRole="button" accessibilityLabel="Close player" hitSlop={8} onPress={p.stop} style={{ padding: space.sm }}>
              <Icon name="close" size={18} color={c.inkSoft} />
            </Pressable>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={p.playing ? 'Pause' : 'Play'}
            onPress={() => {
              tap();
              p.toggle();
            }}
            style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radius.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
          >
            <Icon name={p.playing ? 'pause' : 'play'} size={18} color={c.onPrimary} fill={c.onPrimary} />
          </Pressable>
        </View>
        <View style={{ height: 3, backgroundColor: c.border }}>
          <View style={{ width: `${fraction * 100}%`, height: 3, backgroundColor: c.accent }} />
        </View>
      </View>
    </View>
  );
}
