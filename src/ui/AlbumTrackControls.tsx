/**
 * What the playing track's row in the track list adds under itself: where it is and the controls
 * (Rec.tsx's Tracklist, driven by useAlbumPlayback), plus the bars that stand in for its number
 * while it plays.
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';
import type { AlbumPlayback } from '../lib/albumPlayback';
import { seekAppleMusic } from '../lib/appleMusic';
import { Icon } from './Icon';
import { IconButton, Row, tap } from './kit';
import { Scrubber } from './Scrubber';
import { radius, space, useColors } from './theme';

export function PlayingBars({ color }: { color: string }) {
  return (
    <Svg width={16} height={16} viewBox="0 0 16 16" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x={2} y={6} width={3} height={8} rx={1} fill={color} />
      <Rect x={6.5} y={2} width={3} height={12} rx={1} fill={color} />
      <Rect x={11} y={8} width={3} height={6} rx={1} fill={color} />
    </Svg>
  );
}

export function AlbumTrackControls({ playback }: { playback: AlbumPlayback }) {
  const c = useColors();
  const p = playback.current;
  if (!p) return null;
  return (
    <View style={{ gap: space.sm, paddingBottom: space.md }}>
      <Scrubber position={p.position} duration={p.duration} onSeek={seekAppleMusic} />
      <Row gap={space.xl} style={{ justifyContent: 'center' }}>
        <IconButton icon="skipPrevious" filled size={26} label="Previous track" onPress={() => playback.skip(-1)} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={p.playing ? 'Pause' : 'Play'}
          onPress={() => {
            tap();
            playback.toggle();
          }}
          style={({ pressed }) => ({ width: 52, height: 52, borderRadius: radius.pill, backgroundColor: c.primary, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.8 : 1 })}
        >
          <Icon name={p.playing ? 'pause' : 'play'} size={22} color={c.onPrimary} fill={c.onPrimary} />
        </Pressable>
        <IconButton icon="skipNext" filled size={26} label="Next track" onPress={() => playback.skip(1)} />
      </Row>
    </View>
  );
}
