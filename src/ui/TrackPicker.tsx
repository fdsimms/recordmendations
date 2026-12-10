/** A checkbox list of an album's tracks, for choosing the ones you love most. Compose and the sender's edit tools share it. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { FAVORITE_LINE_MAX, trackKey, type Track } from '../../shared/types';
import { Icon } from './Icon';
import { Card, Divider, Field, Row, T, tap } from './kit';
import { font, space, useColors } from './theme';

/**
 * With `lines` and `onLinesChange`, each chosen track also asks for a line the sender loves from it,
 * typed in their own words. Unchecking a track takes its line with it.
 */
export function TrackPicker({
  tracks,
  value,
  onChange,
  lines,
  onLinesChange,
}: {
  tracks: Track[];
  value: string[];
  onChange: (keys: string[]) => void;
  lines?: Record<string, string>;
  onLinesChange?: (lines: Record<string, string>) => void;
}) {
  const c = useColors();
  const discs = new Set(tracks.map((t) => t.disc)).size > 1;
  const chosen = new Set(value);
  return (
    <Card style={{ gap: 0, paddingVertical: space.sm }}>
      {tracks.map((t, i) => {
        const key = trackKey(t);
        const on = chosen.has(key);
        return (
          <View key={key}>
            {i > 0 ? <Divider /> : null}
            <Pressable
              onPress={() => {
                tap();
                // Keep them in album order, whatever order they were ticked in.
                onChange(tracks.map(trackKey).filter((k) => (k === key ? !on : chosen.has(k))));
                if (on && lines && onLinesChange && key in lines) onLinesChange(Object.fromEntries(Object.entries(lines).filter(([k]) => k !== key)));
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={t.title}
            >
              <Row gap={space.md} style={{ paddingVertical: 10 }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: on ? c.accent : c.inkFaint, backgroundColor: on ? c.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <Icon name="check" size={14} color={c.surface} strokeWidth={3} /> : null}
                </View>
                <T v="small" soft style={{ width: discs ? 34 : 22, textAlign: 'right' }}>
                  {discs ? `${t.disc}.${t.number}` : t.number}
                </T>
                <T numberOfLines={2} style={{ flex: 1, fontFamily: on ? font.semi : undefined }}>
                  {t.title}
                </T>
              </Row>
            </Pressable>
            {on && lines && onLinesChange ? (
              <View style={{ paddingBottom: space.md, paddingLeft: 22 + space.md }}>
                <Field
                  label="A line you love from this track"
                  optional
                  value={lines[key] ?? ''}
                  onChangeText={(line) => onLinesChange({ ...lines, [key]: line })}
                  placeholder="e.g. the line you can't stop singing"
                  maxLength={FAVORITE_LINE_MAX}
                  multiline
                />
              </View>
            ) : null}
          </View>
        );
      })}
    </Card>
  );
}
