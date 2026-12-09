/**
 * The top of a group's page: how many picks you can see here, their average rating, who sent how
 * and the best rated picks. The numbers come from the server
 * (profiles.ts), which counts only what has reached you.
 */
import React from 'react';
import { View } from 'react-native';
import type { GroupProfile as GroupProfileData } from '../../shared/types';
import { useApi } from '../lib/useApi';
import { Section } from '../ui/kit';
import { PickGrid, StatRow } from '../ui/Profile';
import { space } from '../ui/theme';

export function GroupProfile({ groupId, memberCount }: { groupId: string; memberCount: number }) {
  const { data } = useApi<GroupProfileData>(`/groups/${groupId}/profile`);
  if (!data) return null;
  return (
    <View style={{ gap: space.xl }}>
      <StatRow
        stats={[
          { value: String(data.albums), label: data.albums === 1 ? 'Album' : 'Albums' },
          ...(data.average !== null ? [{ value: data.average.toFixed(1), label: 'Average rating' }] : []),
          { value: String(memberCount), label: memberCount === 1 ? 'Person' : 'People' },
        ]}
      />
      {data.topPicks.length > 0 ? (
        <Section title="Best rated here">
          <PickGrid picks={data.topPicks} />
        </Section>
      ) : null}
    </View>
  );
}
