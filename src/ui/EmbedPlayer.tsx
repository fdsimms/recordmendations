/** A service's own player (YouTube, Spotify, SoundCloud...) in a web view on the phone. The web's is EmbedPlayer.web.tsx. */
import React, { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { Player } from '../../shared/embed';
import { WEB_URL } from '../lib/links';
import { radius, useColors } from './theme';

export function EmbedPlayer({ player }: { player: Extract<Player, { type: 'embed' }> }) {
  const c = useColors();
  const [ready, setReady] = useState(false);
  return (
    <View style={{ width: '100%', height: player.height, aspectRatio: player.ratio, borderRadius: radius.md, overflow: 'hidden', backgroundColor: c.fill }}>
      {ready ? null : <ActivityIndicator style={StyleSheet.absoluteFill} color={c.inkSoft} />}
      <WebView
        onLoadEnd={() => setReady(true)}
        // YouTube won't play for a page that doesn't say where it is (its error 153), and a web view opened straight on the player says nothing.
        source={{ uri: player.src, headers: { Referer: WEB_URL } }}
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
