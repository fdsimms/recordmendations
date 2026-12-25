/**
 * Someone's profile: what they've sent that has reached you, the groups you share, and what's
 * between you. Only picks that have arrived show (never ones lined up), and only from groups you're
 * both in; the server decides (profiles.ts), this only draws it.
 */
import { router, Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import type { PersonProfile } from '../../shared/types';
import { useMe } from '../lib/session';
import { useApi } from '../lib/useApi';
import { Facts } from '../ui/Facts';
import { Avatar, ErrorNote, Row, Screen, Section, T } from '../ui/kit';
import { PlayingLately } from '../ui/ListeningHints';
import { Chip, PickGrid, StatRow } from '../ui/Profile';
import { space } from '../ui/theme';
import { PersonSkeleton } from './Skeletons';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const since = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;

export function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { data, error, reload } = useApi<PersonProfile>(`/people/${id}/profile`);
  if (error && !data) return <Screen><ErrorNote message={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen><PersonSkeleton isMe={id === me.id} /></Screen>;
  const name = data.isMe ? 'You' : data.person.name;
  const topStats = [
    ...(data.isMe ? [{ value: String(data.sent), label: 'Sent' }] : []),
    { value: String(data.groups.length), label: data.groups.length === 1 ? 'Club' : 'Clubs' },
    ...(data.average !== null ? [{ average: data.average, label: 'Average rating' }] : []),
  ];
  return (
    <Screen>
      <Stack.Screen options={{ title: data.person.name }} />
      <View style={{ alignItems: 'center', gap: space.sm, paddingTop: space.lg }}>
        <Avatar name={data.person.name} look={data.person.avatar} size={96} />
        <T v="display">{data.person.name}</T>
        {data.since ? (
          <T soft>
            Here since {since(data.since)}
          </T>
        ) : null}
        {data.groups.length > 0 ? (
          <T soft>{data.isMe ? 'Your clubs' : 'Clubs you share'}</T>
        ) : null}
        <Row wrap gap={space.sm} style={{ justifyContent: 'center' }}>
          {data.groups.map((g) => (
            <Chip key={g.id} label={g.name} onPress={() => router.push(`/group/${g.id}`)} />
          ))}
        </Row>
      </View>
      <StatRow stats={topStats} />
      {!data.isMe ? (
        <Section title={`You and ${data.person.name}`}>
          <StatRow
            stats={[
              { value: String(data.sent), label: 'Sent to you' },
              { value: String(data.sentToThem ?? 0), label: 'Sent to them' },
              ...(data.myAverage != null ? [{ average: data.myAverage, label: 'Your average' }] : []),
            ]}
          />
        </Section>
      ) : null}
      {data.picks.length > 0 ? (
        <Section title={data.isMe ? 'What you sent' : `What ${name} sent`}>
          <PickGrid picks={data.picks} showGroup={data.groups.length > 1} />
        </Section>
      ) : (
        <T soft>{data.isMe ? "Nothing you've sent has arrived yet." : `Nothing from ${data.person.name} has reached you yet.`}</T>
      )}
      {data.genres.length > 0 ? (
        <Section title={data.isMe ? 'You send' : `${data.person.name} sends`}>
          <Facts facts={data.genres} />
        </Section>
      ) : null}
      {!data.isMe ? <PlayingLately personId={data.person.id} /> : null}
    </Screen>
  );
}
