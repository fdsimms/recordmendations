/** A service's own player (YouTube, Spotify, SoundCloud...) in a web view on the phone. The web's is EmbedPlayer.web.tsx. */
import React from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { Player } from '../../shared/embed';
import { radius, useColors } from './theme';

export function EmbedPlayer({ player }: { player: Extract<Player, { type: 'embed' }> }) {
  const c = useColors();
  return (
    <View style={{ width: '100%', height: player.height, aspectRatio: player.ratio, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.fill }}>
      <WebView
        source={{ uri: player.src }}
        style={{ flex: 1, backgroundColor: 'transparent' }}
        allowsInlineMediaPlayback
        allowsFullscreenVideo
        mediaPlaybackRequiresUserAction
        setSupportMultipleWindows={false}
        // The embedded page scrolls itself; the screen's own scroll takes over at its edge.
        scrollEnabled={false}
        accessibilityLabel={`${player.source} player`}
      />
    </View>
  );
}
