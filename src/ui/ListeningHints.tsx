/**
 * What the people you share a group with have been playing, when they've chosen to share it (the
 * server decides who is shown, server/src/listening.ts). On Send it's a few albums per person to pick
 * from; on a profile it's their covers.
 */
import React from 'react';
import { View } from 'react-native';
import type { Listening } from '../../shared/types';
import { useApi } from '../lib/useApi';
import { AlbumArt } from './AlbumArt';
import { T, Section } from './kit';
import { ResultRow } from './ResultRow';
import { space } from './theme';

const PER_PERSON = 3;
const COVER = 100;

/** Send: for each person who shares, their albums as rows to pick from. `groupId` narrows it to one group. */
export function ListeningHints({ groupId, onPick, busyKey }: { groupId?: string; onPick: (appleId: string) => void; busyKey: string | null }) {
  const { data } = useApi<Listening[]>(groupId ? `/listening?groupId=${groupId}` : '/listening');
  if (!data?.length) return null;
  return (
    <>
      {data.map((l) => (
        <Section key={l.userId} title={`${l.name} has been playing`}>
          <View style={{ gap: space.md }}>
            {l.albums.slice(0, PER_PERSON).map((a) => (
              <ResultRow key={a.appleId} art={a.artworkUrl} title={a.title} details={[a.artist]} busy={busyKey === a.appleId} onPress={() => onPick(a.appleId)} />
            ))}
          </View>
        </Section>
      ))}
    </>
  );
}

/** A profile: the covers of what they've been playing, if they share it with you. */
export function PlayingLately({ personId }: { personId: string }) {
  const { data } = useApi<Listening | null>(`/people/${personId}/listening`);
  if (!data) return null;
  return (
    <Section title="Playing lately">
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
        {data.albums.map((a) => (
          <View key={a.appleId} style={{ width: COVER, gap: 4 }} accessible accessibilityLabel={`${a.title} by ${a.artist}`}>
            <AlbumArt uri={a.artworkUrl} size={COVER} />
            <T v="small" numberOfLines={2} style={{ fontWeight: '700' }}>
              {a.title}
            </T>
            <T v="small" soft numberOfLines={1}>
              {a.artist}
            </T>
          </View>
        ))}
      </View>
    </Section>
  );
}
