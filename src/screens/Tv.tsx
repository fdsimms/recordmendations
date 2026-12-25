/** The TV: a pick that's a YouTube video, on a set in its own colors. The lights go down while it's on, and when it ends there's a place to rate it (Play.tsx opens it). */
import React, { useEffect } from 'react';
import { useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { OwnPlace } from '../ui/PlayRow';
import { Highlight } from '../ui/Highlight';
import { Row, T } from '../ui/kit';
import { Said } from '../ui/Note';
import { size, space, useIsWide, WIDE } from '../ui/theme';
import { AERIAL, Room, TvSet } from '../ui/tv/TvSet';
import { useTv } from '../ui/tv/useTv';
import { Finished, Page, type PlayerProps } from './PlayParts';

/** The widest the set gets, and how near a phone's edges it comes: YouTube wants its player as big as it can be. */
const BIGGEST = 640;
const EDGE = space.xs;
export const tvWidth = (window: number, wide: boolean) => Math.min(BIGGEST, wide ? window * 0.56 : window - EDGE * 2);
/** Everything but the TV, with the lights down. It still has to be readable. */
const DIMMED = 0.6;

export function Tv({ rec, me, start, video, onRated }: PlayerProps & { video: string }) {
  const tv = useTv(rec.id, start);
  const wide = useIsWide();
  const window = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const width = tvWidth(window.width, wide);
  const { album } = rec;
  const lights = useSharedValue(1);
  useEffect(() => {
    lights.value = withTiming(tv.on ? 0 : 1, { duration: 700 });
  }, [tv.on]);
  const dimmed = useAnimatedStyle(() => ({ opacity: DIMMED + (1 - DIMMED) * lights.value }));

  const set = (
    <View style={{ alignItems: 'center', marginHorizontal: wide ? 0 : -space.xl, marginBottom: space.md }}>
      <TvSet tv={tv} video={video} title={album.title} width={width} />
    </View>
  );
  const about = (
    <Animated.View style={[{ gap: space.xl }, dimmed]}>
      {tv.failed ? (
        <View style={{ gap: space.md }}>
          <T>YouTube won't play this one here. You can still watch it on YouTube.</T>
          <OwnPlace album={album} me={me} button />
        </View>
      ) : null}
      {tv.ended ? <Finished rec={rec} onRated={onRated} /> : null}
      <View style={{ alignItems: 'flex-start' }}>
        <Highlight kind="title" size={size.display} level={1}>
          {album.title}
        </Highlight>
        <Highlight kind="artist" size={size.section}>
          {album.artist}
        </Highlight>
      </View>
      <Said note={rec.note} meaning={rec.meaning} who={rec.from} name={rec.from.id === me.id ? 'You' : rec.from.name} />
    </Animated.View>
  );
  return (
    <Page close="Close the TV" backdrop={<Room lights={lights} top={top + space.sm + AERIAL} middle={wide ? (width - Math.min(WIDE, window.width - space.xl * 2)) / 2 : 0} width={width} />}>
      {wide ? (
        <Row gap={space.xxl} style={{ alignItems: 'flex-start' }}>
          {set}
          <View style={{ flex: 1, paddingTop: AERIAL }}>{about}</View>
        </Row>
      ) : (
        <>
          {set}
          {about}
        </>
      )}
    </Page>
  );
}
