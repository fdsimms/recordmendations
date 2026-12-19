/** Clubs: the ones you're in, and starting or joining another. It was a card in Settings, where it was easy to miss. (Internally a club is still a group.) */
import { router } from 'expo-router';
import React from 'react';
import type { Group } from '../../shared/types';
import { useApi } from '../lib/useApi';
import { accountCorner } from '../ui/AccountMenu';
import { Button, Card, Divider, ListRow, Screen, T } from '../ui/kit';
import { space } from '../ui/theme';
import { JoinWithCodeButton } from './Join';

export function GroupsScreen() {
  const { data: groups } = useApi<Group[]>('/groups');
  return (
    <Screen topInset corner={accountCorner}>
      <T v="display">Clubs</T>
      <Card style={{ gap: space.sm }}>
        {groups?.map((g) => (
          <ListRow key={g.id} title={g.name} subtitle={g.members.map((m) => m.name).join(', ')} onPress={() => router.push(`/group/${g.id}`)} />
        ))}
        {groups?.length ? <Divider /> : null}
        <Button label="Start a club" kind="ghost" icon="plus" onPress={() => router.push('/group-new')} style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }} />
        <JoinWithCodeButton />
      </Card>
    </Screen>
  );
}
