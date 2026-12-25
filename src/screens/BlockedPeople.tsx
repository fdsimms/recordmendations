import React, { useState } from 'react';
import type { Person } from '../../shared/types';
import { useApi } from '../lib/useApi';
import { Avatar, Button, Card, Divider, Row, Section, T } from '../ui/kit';
import { unblockPerson } from '../ui/Moderation';
import { space } from '../ui/theme';

/** Settings: the people this person has blocked, with a way to undo it. Nothing shows until they've blocked someone. */
export function BlockedPeople() {
  const { data } = useApi<Person[]>('/me/blocks');
  const [unblocking, setUnblocking] = useState<string | null>(null);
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
              <Button
                label="Unblock"
                kind="secondary"
                small
                busy={unblocking === p.id}
                onPress={() => {
                  setUnblocking(p.id);
                  void unblockPerson(p).finally(() => setUnblocking(null));
                }}
              />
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
