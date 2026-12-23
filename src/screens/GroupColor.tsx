/** The club's color, for its admins: six to choose from, shown beside its name in Settings, Send and Today. */
import React from 'react';
import { View } from 'react-native';
import { CLUB_COLORS } from '../../shared/clubColor';
import type { Group } from '../../shared/types';
import { messageOf, patch } from '../lib/api';
import { notify } from '../lib/confirm';
import { invalidate } from '../lib/useApi';
import { Card, Row, Section, T } from '../ui/kit';
import { picked } from '../ui/picked';
import { radius, space, useColors } from '../ui/theme';
import { reach, Touch } from '../ui/Touch';

export function GroupColor({ g }: { g: Group }) {
  const c = useColors();
  return (
    <Section title="Color">
      <Card>
        <T soft>Shown next to {g.name} everywhere.</T>
        <Row gap={space.md} wrap>
          {CLUB_COLORS.map((color) => {
            const on = color === g.color;
            return (
              <Touch
                key={color}
                hitSlop={reach(36)}
                accessibilityRole="radio"
                {...picked(on)}
                accessibilityLabel={`Color ${CLUB_COLORS.indexOf(color) + 1}`}
                onPress={async () => {
                  if (on) return;
                  try {
                    await patch(`/groups/${g.id}`, { color });
                    invalidate();
                  } catch (e) {
                    notify("Couldn't change the color", messageOf(e));
                  }
                }}
              >
                {/* Selection is an outline over the same size square, so nothing shifts. */}
                <View style={{ width: 36, height: 36, borderRadius: radius.sm + 2, backgroundColor: color, borderWidth: 3, borderColor: on ? c.ink : 'transparent' }} />
              </Touch>
            );
          })}
        </Row>
      </Card>
    </Section>
  );
}
