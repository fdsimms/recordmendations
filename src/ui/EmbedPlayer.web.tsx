/** A service's own player (YouTube, Spotify, SoundCloud...) as an iframe on the web. The phone's is EmbedPlayer.tsx. */
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import type { Player } from '../../shared/embed';
import { radius, useColors } from './theme';

export function EmbedPlayer({ player }: { player: Extract<Player, { type: 'embed' }> }) {
  const c = useColors();
  const [ready, setReady] = useState(false);
  return (
    <View style={{ width: '100%', height: player.height, aspectRatio: player.ratio, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.fill }}>
      {ready ? null : <ActivityIndicator style={StyleSheet.absoluteFill} color={c.inkSoft} />}
      {React.createElement('iframe', {
        onLoad: () => setReady(true),
        src: player.src,
        title: `${player.source} player`,
        allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture; clipboard-write',
        allowFullScreen: true,
        loading: 'lazy',
        style: { border: 0, width: '100%', height: '100%', position: 'relative' },
      })}
    </View>
  );
}
