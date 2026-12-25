/**
 * An episode's transcript under its player: the line being spoken is highlighted and kept in view,
 * and tapping a line offers "Play from here" and "Pin this moment" (the pin goes to the comment box,
 * Rec.tsx). It is the show's own transcript, fetched by the server (server/src/transcripts.ts), so it
 * draws nothing for an episode whose show publishes none. It only reads: nothing here is ever a rating.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { formatClock } from '../../shared/embed';
import { lineAt, type TranscriptLine } from '../../shared/transcript';
import { useApi } from '../lib/useApi';
import { useReduceMotion } from '../lib/useReduceMotion';
import { usePlayer, type PlayerTrack } from '../lib/player';
import { Button, Card, Row, T, tap } from './kit';
import type { PinProps } from './MediaPlayer';
import { radius, space, useColors } from './theme';

export interface TranscriptResponse {
  lines: TranscriptLine[];
}

const HEIGHT = 320;

/** `track` is null for an episode that doesn't play in the app's own player: the lines can be read and pinned, not played from. */
export function Transcript({ recId, track, mine, pin }: { recId: string; track: PlayerTrack | null; mine: boolean; pin?: PinProps }) {
  const { data, error } = useApi<TranscriptResponse>(`/recs/${recId}/transcript`);
  const p = usePlayer();
  const c = useColors();
  const scroll = useRef<ScrollViewInstance>(null);
  const still = useReduceMotion();
  const tops = useRef<Record<number, number>>({});
  const [picked, setPicked] = useState<number | null>(null);
  // Following stops when the person scrolls the list themselves, and comes back with a button.
  const [follow, setFollow] = useState(true);
  const lines = data?.lines ?? [];
  const current = mine ? lineAt(lines, p.position) : -1;

  useEffect(() => {
    const top = tops.current[current];
    if (follow && top !== undefined) scroll.current?.scrollTo({ y: Math.max(0, top - 48), animated: still === false });
  }, [current, follow, still]);

  if (!data && !error) {
    return (
      <Row gap={space.sm}>
        <ActivityIndicator size="small" color={c.inkSoft} />
        <T v="small" soft>
          Looking for a transcript
        </T>
      </Row>
    );
  }
  if (lines.length === 0) return null;
  return (
    <Card style={{ gap: space.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <T level={2} v="heading">Transcript</T>
        {mine && !follow ? <Button small kind="secondary" label="Follow along" onPress={() => setFollow(true)} /> : null}
      </Row>
      <T v="small" soft>
        From the show's feed
      </T>
      <ScrollView ref={scroll} style={{ maxHeight: HEIGHT }} nestedScrollEnabled onScrollBeginDrag={() => setFollow(false)} showsVerticalScrollIndicator>
        <View style={{ gap: 2 }}>
          {lines.map((line, i) => {
            const playing = i === current;
            const open = picked === i;
            const pinned = pin?.pinnedAt === line.at;
            return (
              <Pressable
                key={`${line.at}-${i}`}
                accessibilityRole="button"
                accessibilityLabel={`${formatClock(line.at)}. ${line.text}`}
                accessibilityState={{ selected: open }}
                aria-expanded={Platform.OS === 'web' ? open : undefined}
                onLayout={(e) => {
                  tops.current[i] = e.nativeEvent.layout.y;
                }}
                onPress={() => {
                  tap();
                  setPicked(open ? null : i);
                }}
                style={{ borderRadius: radius.md, padding: space.md, gap: space.xs, backgroundColor: playing ? c.titleMark : open ? c.fill : 'transparent' }}
              >
                <T v="small" color={playing ? c.onTitleMark : undefined} soft={!playing}>
                  {formatClock(line.at)}
                </T>
                <T color={playing ? c.onTitleMark : undefined}>{line.text}</T>
                {open ? (
                  <Row style={{ marginTop: space.xs }}>
                    {track ? (
                      <Button
                        small
                        kind="secondary"
                        label="Play from here"
                        onPress={() => {
                          setFollow(true);
                          p.load(track, line.at);
                        }}
                      />
                    ) : null}
                    {pin ? (
                      <Button
                        small
                        icon="clock"
                        label={pinned ? 'Pinned' : 'Pin this moment'}
                        onPress={() => {
                          pin.onPin(line.at);
                          setPicked(null);
                        }}
                      />
                    ) : null}
                  </Row>
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </Card>
  );
}
