import React from 'react';
import { View } from 'react-native';
import type { Delivery } from '../../shared/types';
import { Avatar, Row, T } from './kit';
import { space } from './theme';

/**
 * Who picked today's album and what they said about it, in one block that names them once. The
 * club's name is left out, since the card sits under it. The album's own page has the longer
 * version (`SenderNote`).
 */
export function PickedBy({ d }: { d: Pick<Delivery, 'from' | 'club' | 'toEveryone' | 'note' | 'meaning'> }) {
  return (
    <Row gap={space.md} style={{ alignItems: d.note || d.meaning ? 'flex-start' : 'center' }}>
      <Avatar name={d.from.name} look={d.from.avatar} size={36} />
      <View style={{ flex: 1, gap: space.xs }}>
        <T v="small" soft>
          {d.club ? `${d.from.name}'s pick` : `Picked by ${d.from.name}${d.toEveryone ? ' for everyone' : ''}`}
        </T>
        {d.note ? <T style={{ fontStyle: 'italic' }}>“{d.note}”</T> : null}
        {d.meaning ? <T>{d.meaning}</T> : null}
      </View>
    </Row>
  );
}
