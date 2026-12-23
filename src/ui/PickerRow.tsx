/**
 * A setting with one value from a list, the way a phone's own Settings shows it: the label, the
 * current value and a chevron on one row, and the list in a sheet once tapped. For a short choice
 * made in the moment (a filter, a step of a form) the pills of `Choice` stay the better fit.
 */
import React, { useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { Icon } from './Icon';
import { Divider, T, tap } from './kit';
import { picked } from './picked';
import { font, radius, space, useColors } from './theme';
import { reach, Touch } from './Touch';

export function PickerRow<V extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: V; label: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value)?.label ?? '';
  return (
    <>
      <Touch
        hitSlop={reach(44, 32)}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current}`}
        accessibilityHint="Opens the list to choose from"
        onPress={() => {
          tap();
          setOpen(true);
        }}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs, opacity: pressed ? 0.7 : 1 })}
      >
        <T style={{ flex: 1 }}>{label}</T>
        <T soft numberOfLines={1} style={{ flexShrink: 1 }}>
          {current}
        </T>
        <Icon name="chevronDown" size={18} color={c.inkFaint} />
      </Touch>
      {open ? (
        <PickerSheet
          title={label}
          options={options}
          value={value}
          onPick={(v) => {
            setOpen(false);
            if (v !== value) onChange(v);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}

function PickerSheet<V extends string | number>({ title, options, value, onPick, onClose }: { title: string; options: { value: V; label: string }[]; value: V; onPick: (v: V) => void; onClose: () => void }) {
  const c = useColors();
  const { height } = useWindowDimensions();
  const scroll = useRef<ScrollViewInstance>(null);
  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <Pressable accessibilityLabel="Cancel" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <View
          style={{
            width: '100%',
            maxWidth: 360,
            maxHeight: height * 0.7,
            borderRadius: radius.lg,
            backgroundColor: c.surface,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: c.border,
            boxShadow: c.float,
            overflow: 'hidden',
          }}
        >
          <View style={{ paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.sm }}>
            <T level={2} v="heading">{title}</T>
          </View>
          <ScrollView ref={scroll} contentContainerStyle={{ paddingHorizontal: space.xl, paddingBottom: space.md }}>
            {options.map((o, i) => {
              const on = o.value === value;
              return (
                // Opens with the chosen one in view, even far down a long list (5 PM of 24 hours).
                <View key={String(o.value)} onLayout={on ? (e) => scroll.current?.scrollTo({ y: Math.max(0, e.nativeEvent.layout.y - 96), animated: false }) : undefined}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable
                    accessibilityRole="radio"
                    {...picked(on)}
                    onPress={() => {
                      tap();
                      onPick(o.value);
                    }}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, opacity: pressed ? 0.7 : 1 })}
                  >
                    <T style={[{ flex: 1 }, on && { fontFamily: font.semi }]} color={on ? c.accent : undefined}>
                      {o.label}
                    </T>
                    {on ? <Icon name="check" size={18} color={c.accent} strokeWidth={2.6} /> : null}
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
