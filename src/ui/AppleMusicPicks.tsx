/**
 * On Send: the albums the person plays most in Apple Music, to pick from. It's their own listening
 * read on this phone and sent nowhere (what's shared with a group is a separate switch in Settings).
 * Off until they turn it on here or in Settings; iPhone only, so it draws nothing anywhere else.
 */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { ListeningAlbum } from '../../shared/types';
import { appleMusicAccess, appleMusicAvailable, askAppleMusic, DENIED_COPY, NOTHING_COPY, playedAlbums, useSuggestFromMusic } from '../lib/appleMusic';
import { messageOf } from '../lib/api';
import { Button, Card, ErrorNote, Section, T } from './kit';
import { ResultRow, ResultRowBones } from './ResultRow';
import { Skeleton } from './Skeleton';
import { space } from './theme';

export function AppleMusicPicks({ onPick, busyKey }: { onPick: (appleId: string) => void; busyKey: string | null }) {
  const [on, setOn] = useSuggestFromMusic();
  const [albums, setAlbums] = useState<ListeningAlbum[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!on) return;
    let current = true;
    setError(null);
    playedAlbums()
      .then((r) => current && setAlbums(r))
      .catch((e) => current && setError(messageOf(e)));
    return () => {
      current = false;
    };
  }, [on]);

  if (!appleMusicAvailable || on === null) return null;

  if (!on) {
    return (
      <Card>
        <T>Pick from your Apple Music</T>
        <T v="small" soft>
          Shows the albums you play most. This stays on your phone.
        </T>
        {error ? <ErrorNote message={error} /> : null}
        <Button
          label="Show my albums"
          kind="secondary"
          onPress={async () => {
            const access = appleMusicAccess() === 'authorized' ? 'authorized' : await askAppleMusic();
            if (access === 'authorized') {
              setError(null);
              await setOn(true);
            } else setError(DENIED_COPY);
          }}
          style={{ alignSelf: 'flex-start' }}
        />
      </Card>
    );
  }
  if (error) return <ErrorNote message={error} onRetry={() => void setOn(true)} />;
  if (!albums) {
    return (
      <Section title="From your Apple Music">
        <Skeleton label="Loading your Apple Music" gap={space.md}>
          {[0, 1, 2, 3].map((i) => (
            <ResultRowBones key={i} i={i} />
          ))}
        </Skeleton>
      </Section>
    );
  }
  return (
    <Section title="From your Apple Music">
      {albums.length === 0 ? (
        <T soft>{NOTHING_COPY}</T>
      ) : (
        <View style={{ gap: space.md }}>
          {albums.map((a) => (
            <ResultRow key={a.appleId} art={a.artworkUrl} title={a.title} details={[a.artist]} busy={busyKey === a.appleId} onPress={() => onPick(a.appleId)} />
          ))}
        </View>
      )}
    </Section>
  );
}
