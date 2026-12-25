/**
 * The parts of the playing track's row in an album's track list (screens/RecTracks.tsx, driven by
 * useAlbumPlayback): the button that takes its number's place, where the song is, and for something
 * playing that isn't in the list, the buttons to the next and previous song.
 */
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import type { AlbumPlayback } from '../lib/albumPlayback';
import { seekAppleMusic } from '../lib/appleMusic';
import { Icon } from './Icon';
import { IconButton, Row, tap } from './kit';
import { Scrubber } from './Scrubber';
import { space, useColors } from './theme';
import { Touch } from './Touch';

const BUTTON = 44;

/** Drawn like the button on the record. The row around it is what gets tapped. */
export function PlayPause({ playing, busy }: { playing: boolean; /** Tapped, and not playing yet. */ busy?: boolean }) {
  const c = useColors();
  return (
    <View style={{ width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, backgroundColor: c.titleMark, alignItems: 'center', justifyContent: 'center' }}>
      {busy ? <ActivityIndicator size="small" color={c.onTitleMark} /> : <Icon name={playing ? 'pause' : 'play'} size={20} color={c.onTitleMark} fill={c.onTitleMark} />}
    </View>
  );
}

export function TrackScrubber({ playback }: { playback: AlbumPlayback }) {
  const p = playback.current;
  return p ? <Scrubber inline position={p.position} duration={p.duration} onSeek={seekAppleMusic} /> : null;
}

export function TrackSkips({ playback }: { playback: AlbumPlayback }) {
  const playing = !!playback.current?.playing;
  return (
    <Row gap={space.xl} style={{ justifyContent: 'center' }}>
      <IconButton icon="skipPrevious" filled size={24} label="Previous track" onPress={() => playback.skip(-1)} />
      <Touch
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause' : 'Play'}
        onPress={() => {
          tap();
          playback.toggle();
        }}
        style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
      >
        <PlayPause playing={playing} busy={playback.busy} />
      </Touch>
      <IconButton icon="skipNext" filled size={24} label="Next track" onPress={() => playback.skip(1)} />
    </Row>
  );
}
