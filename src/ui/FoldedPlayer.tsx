/**
 * A service's embedded player for a whole album, which is as tall as half the page and lists the
 * songs a second time: kept behind the record until it's asked for, so the songs below stay close
 * to the note. `open` starts it unfolded, for someone who pressed play on Today to get here.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import type { Album, Me } from '../../shared/types';
import { space } from './theme';
import { OwnPlace, PlayRow } from './PlayRow';

export function FoldedPlayer({ album, me, open, children }: { album: Pick<Album, 'kind' | 'title' | 'artist' | 'links'>; me: Pick<Me, 'service' | 'podcastService'>; open: boolean; children: React.ReactNode }) {
  const [shown, setShown] = useState(open);
  if (!shown) return <PlayRow album={album} me={me} play={{ playing: false, press: () => setShown(true), label: `Show the player for ${album.title}` }} />;
  return (
    <View style={{ gap: space.sm }}>
      {children}
      <OwnPlace album={album} me={me} />
    </View>
  );
}
