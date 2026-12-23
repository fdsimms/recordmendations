/** The sheet Settings opens from your avatar: a circle color and an emoji, or your initial. */
import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { AVATAR_COLORS, AVATAR_EMOJI, type AvatarLook } from '../../shared/avatar';
import { useReduceMotion } from '../lib/useReduceMotion';
import { Avatar, Button, T } from '../ui/kit';
import { picked } from '../ui/picked';
import { radius, space, useColors } from '../ui/theme';
import { reach, Touch } from '../ui/Touch';

const COLUMNS = 8;

export function AvatarPicker({ name, look, onSave, onClose }: { name: string; look: AvatarLook; onSave: (look: AvatarLook) => Promise<void>; onClose: () => void }) {
  const c = useColors();
  const still = useReduceMotion();
  const [draft, setDraft] = useState(look);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      await onSave(draft);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal transparent visible animationType={still ? 'fade' : 'slide'} onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable accessibilityLabel="Close" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <View accessibilityViewIsModal style={{ backgroundColor: c.bg, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, padding: space.lg, gap: space.lg, borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border }}>
          <T level={2} v="heading" style={{ textAlign: 'center' }}>
            Your avatar
          </T>
          <View style={{ alignItems: 'center' }}>
            <Avatar name={name} look={draft} size={88} />
          </View>
          <View style={{ gap: space.sm }}>
            <T level={3} v="label">Color</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
              {AVATAR_COLORS.map((color) => (
                <Touch
                  key={color}
                  hitSlop={reach(38)}
                  onPress={() => setDraft({ ...draft, color })}
                  accessibilityRole="radio"
                  accessibilityLabel={`Color ${AVATAR_COLORS.indexOf(color) + 1}`}
                  {...picked(draft.color === color)}
                  // Selection is an outline around the color, so nothing moves when it changes.
                  style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: color, borderWidth: 2, borderColor: draft.color === color ? c.ink : 'transparent' }}
                />
              ))}
            </View>
          </View>
          <View style={{ gap: space.sm }}>
            <T level={3} v="label">Emoji</T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: space.xs }}>
              {[null, ...AVATAR_EMOJI].map((emoji) => (
                <Pressable
                  key={emoji ?? 'initial'}
                  onPress={() => setDraft({ ...draft, emoji })}
                  accessibilityRole="radio"
                  accessibilityLabel={emoji ?? 'Use my initial'}
                  {...picked(draft.emoji === emoji)}
                  style={{ width: `${100 / COLUMNS}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, borderWidth: 2, borderColor: draft.emoji === emoji ? c.ink : 'transparent' }}
                >
                  <T v={emoji ? 'heading' : 'small'}>{emoji ?? name.slice(0, 1).toUpperCase()}</T>
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Button label="Cancel" kind="secondary" onPress={onClose} style={{ flex: 1 }} />
            <Button label="Save" busy={busy} onPress={save} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
