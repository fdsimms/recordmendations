import React from 'react';
import type { Person } from '../../shared/types';
import { useApi } from '../lib/useApi';
import { Avatar, Button, Card, Divider, Row, Section, T } from '../ui/kit';
import { unblockPerson } from '../ui/Moderation';
import { space } from '../ui/theme';

/** Settings: the people this person has blocked, with a way to undo it. Nothing shows until they've blocked someone. */
export function BlockedPeople() {
  const { data } = useApi<Person[]>('/me/blocks');
  if (!data?.length) return null;
  return (
    <Section title="Blocked people">
      <Card style={{ gap: space.md }}>
        {data.map((p, i) => (
          <React.Fragment key={p.id}>
            {i > 0 ? <Divider /> : null}
            <Row>
              <Avatar name={p.name} look={p.avatar} size={32} />
              <T style={{ flex: 1 }} numberOfLines={1}>
                {p.name}
              </T>
              <Button label="Unblock" kind="secondary" small onPress={() => void unblockPerson(p)} />
            </Row>
          </React.Fragment>
        ))}
      </Card>
      <T v="small" soft>
        You don't see their comments, notes or albums. They aren't told.
      </T>
    </Section>
  );
}
