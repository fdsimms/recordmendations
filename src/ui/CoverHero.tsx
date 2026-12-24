/**
 * An album at the top of a page: its cover from edge to edge, with the title and artist marked over
 * its bottom edge. On a desktop window the cover keeps to its column.
 */
import { Image } from 'expo-image';
import React, { useRef } from 'react';
import { PixelRatio, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { heroCoverHeight } from '../../shared/hero';
import { artworkAt } from '../../shared/links';
import type { Album } from '../../shared/types';
import { AlbumTitle } from './Album';
import { Icon } from './Icon';
import { space, useColors, useIsWide } from './theme';
import { type Box, useCoverFlight } from './wrap/Flight';

/** The cover on a desktop window. */
const WIDE_COVER = 440;
/** How far the marks reach up over the cover, and in from its side. */
const OVERLAP = 30;
const INSET = space.lg - 2;
/** How long it fades in. On the web a cover that's still loading as another page opens over it fades out for good, so there it doesn't. */
const FADE = Platform.OS === 'web' ? null : 200;

/** The cover's width and height here. `crop` lets a short window take a strip off it (Today, where the play button should show). */
export function useCoverSize(kind: Album['kind'], crop?: boolean): { width: number; height: number } {
  const window = useWindowDimensions();
  const width = useIsWide() ? WIDE_COVER : window.width;
  if (kind === 'video') return { width, height: Math.round((width * 9) / 16) };
  return { width, height: crop && width !== WIDE_COVER ? heroCoverHeight(width, window.height) : width };
}

export function CoverHero({
  album,
  crop,
  level,
  onCover,
  coverLabel,
  onTitle,
  titleLabel,
}: {
  album: Pick<Album, 'kind' | 'title' | 'artist' | 'artworkUrl'>;
  crop?: boolean;
  level?: 1 | 2;
  onCover: () => void;
  /** What tapping the cover does, for screen readers. Left out when the title does the same, so they meet it once. */
  coverLabel?: string;
  onTitle?: () => void;
  titleLabel?: string;
}) {
  const c = useColors();
  const wide = useIsWide();
  const { width, height } = useCoverSize(album.kind, crop);
  // Apple serves a cover at any size asked for; steps of 300 keep the same picture for every phone of about one size.
  const px = Math.min(1200, Math.ceil((width * PixelRatio.get()) / 300) * 300);
  const src = artworkAt(album.artworkUrl, px);
  // Just unwrapped, it flies in from there.
  const box = useRef<Box>(null);
  const coming = useCoverFlight(box, album.artworkUrl);
  const title = <AlbumTitle album={album} level={level} width={width - INSET * 2} />;
  return (
    <View style={coming ? { opacity: 0 } : undefined}>
      <Pressable
        ref={box}
        onPress={onCover}
        disabled={!src && !!coverLabel}
        accessibilityRole="imagebutton"
        accessibilityLabel={coverLabel}
        {...(coverLabel ? null : { accessible: false, 'aria-hidden': true, tabIndex: -1 as const })}
        style={{ width, height, backgroundColor: c.fill, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', ...(wide ? { borderRadius: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: c.artEdge } : null) }}
      >
        {src ? (
          <Image source={{ uri: src }} placeholder={{ uri: artworkAt(album.artworkUrl, 100) ?? undefined }} placeholderContentFit="cover" style={{ width, height }} contentFit="cover" transition={FADE} accessibilityIgnoresInvertColors />
        ) : (
          <Icon name="note" size={72} color={c.inkFaint} />
        )}
      </Pressable>
      <View style={{ marginTop: -OVERLAP, paddingLeft: INSET, paddingRight: INSET, alignItems: 'flex-start' }}>
        {onTitle ? (
          <Pressable onPress={onTitle} accessibilityRole="button" accessibilityLabel={titleLabel} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
            {title}
          </Pressable>
        ) : (
          title
        )}
      </View>
    </View>
  );
}
