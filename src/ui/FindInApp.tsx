import React from 'react';
import { findInAppLinks, type PodcastService, type Service } from '../../shared/links';
import { openLink } from '../lib/open';
import { Button, Row, T } from './kit';
import { space } from './theme';
import { View } from 'react-native';

/** Send's way into the person's own app: find the album, episode, video or mix there, copy its link and paste it back. */
export function FindInApp({ kind, me }: { kind: 'album' | 'episode' | 'video'; me: { service: Service; podcastService: PodcastService } }) {
  const apps = findInAppLinks(kind, me);
  return (
    <View style={{ gap: space.sm }}>
      <Row gap={space.sm} wrap>
        {apps.map((a) => (
          <Button key={a.label} kind="secondary" small icon="external" label={`Open ${a.label}`} onPress={() => void openLink(a.url, a.appUrl)} />
        ))}
      </Row>
      <T v="small" soft>
        Find it there, use Share to copy its link, then come back and paste it here.
      </T>
    </View>
  );
}
