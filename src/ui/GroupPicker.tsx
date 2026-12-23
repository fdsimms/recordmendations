/**
 * Send's "Sending to" row: which group the pick you're about to find goes to. Shown only when two or more
 * groups take this kind of pick; with one there's nothing to choose.
 */
import React from 'react';
import { View } from 'react-native';
import { QUEUE_MAX, type Group } from '../../shared/types';
import { Choice, T } from './kit';
import { space } from './theme';

/** Said on Send before a search, and on Compose before a note is written, when a group's queue is full (the server refuses with the same words). */
export function queueFullNote(group: Group, meId: string): string {
  const others = group.members.filter((m) => m.id !== meId);
  return `You already have ${QUEUE_MAX} lined up for ${others.length === 1 && group.mode !== 'club' ? others[0].name : group.name}. Add another once one of them goes out.`;
}

export function GroupPicker({ groups, value, lined, onChange }: { groups: Group[]; value: string; lined: number; onChange: (id: string) => void }) {
  const name = groups.find((g) => g.id === value)?.name;
  return (
    <View style={{ gap: space.sm }}>
      <T level={2} v="label">Sending to</T>
      <Choice options={groups.map((g) => ({ value: g.id, label: g.name, color: g.color }))} value={value} onChange={onChange} />
      <T v="small" soft>
        {lined} of {QUEUE_MAX} lined up in {name}
      </T>
    </View>
  );
}
