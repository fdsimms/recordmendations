/**
 * Compose's question when a group's queue is full: which of the picks lined up the new one takes the
 * place of. Nothing is chosen to begin with, since the one chosen is deleted, and each shows the note
 * that would go with it. The share sheet asks the same thing (targets/share/ShareViewController.swift).
 */
import React from 'react';
import { Pressable, View } from 'react-native';
import { kindNoun, type Album, type Group, type QueuedRec } from '../../shared/types';
import { nextUpIn } from '../lib/queue';
import { AlbumArt } from './AlbumArt';
import { linedUpNote } from './GroupPicker';
import { tap, T } from './kit';
import { picked } from './picked';
import { font, radius, space, useColors } from './theme';

export function ReplacePick({ album, group, meId, queue, options, value, onChange }: { album: Album; group: Group; meId: string; queue: QueuedRec[]; options: QueuedRec[]; value: string | null; onChange: (id: string) => void }) {
  const nextUp = nextUpIn(queue, group.id);
  // In a pair they're all for the same person, and in an album club for everyone: only say who when it differs.
  const sayWho = group.mode !== 'club' && group.members.length > 2;
  return (
    <View style={{ gap: space.sm }}>
      <T level={2} v="label">Which one should it replace?</T>
      <T soft>
        {linedUpNote(group, meId)} This {kindNoun(album.kind)} takes the place of the one you choose.
      </T>
      <View accessibilityRole="radiogroup" style={{ gap: space.sm, marginVertical: space.xs }}>
        {options.map((r) => (
          <PickRow key={r.id} r={r} who={sayWho || r.held ? (r.to ? `For ${r.to.name}` : 'For everyone') : null} next={r.id === nextUp} on={r.id === value} onPress={() => onChange(r.id)} />
        ))}
      </View>
      <T v="small" soft>
        The one you replace won't go out, and anything you wrote about it is deleted.
      </T>
    </View>
  );
}

function PickRow({ r, who, next, on, onPress }: { r: QueuedRec; who: string | null; next: boolean; on: boolean; onPress: () => void }) {
  const c = useColors();
  const words = r.note || r.meaning;
  return (
    <Pressable
      accessibilityRole="radio"
      {...picked(on)}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.md,
        padding: space.md,
        borderRadius: radius.md,
        backgroundColor: c.surface,
        borderWidth: 1,
        borderColor: on ? c.accent : c.border,
        // The second pixel of the chosen one's edge is an outline, so choosing it moves nothing.
        boxShadow: on ? `0 0 0 1px ${c.accent}` : undefined,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <AlbumArt uri={r.album.artworkUrl} size={52} radius={6} />
      <View style={{ flex: 1 }}>
        <T numberOfLines={1} style={{ fontFamily: font.semi }}>
          {r.album.title}
        </T>
        <T v="small" soft numberOfLines={1}>
          {r.album.artist}
        </T>
        {who ? (
          <T v="small" soft numberOfLines={1}>
            {who}
          </T>
        ) : null}
        {words ? (
          <T v="small" soft numberOfLines={2}>
            “{words}”
          </T>
        ) : null}
        <T v="small" color={on ? c.danger : next ? c.accent : c.inkSoft} style={{ fontFamily: font.semi }}>
          {on ? 'Will be replaced' : next ? 'Next up' : r.held ? "Won't go out yet" : 'After that'}
        </T>
      </View>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: on ? c.accent : c.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
        {on ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.accent }} /> : null}
      </View>
    </Pressable>
  );
}
