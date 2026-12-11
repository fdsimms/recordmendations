/** What a shelf tile says besides the cover, title and artist: whose pick it was, and who rated it. */
import React from 'react';
import { View } from 'react-native';
import { othersRating, yourRating } from '../../shared/shelf';
import type { HistoryItem } from '../../shared/types';
import { Star } from '../ui/Icon';
import { T } from '../ui/kit';
import { Stars } from '../ui/Stars';
import { font, useColors } from '../ui/theme';

export const pickLabel = (h: HistoryItem) => (h.direction === 'received' ? `${h.from.name}'s pick` : 'Your pick');

/** Sits on the cover's top-left corner, so the tile's text is only title, artist and ratings. */
export function PickBadge({ h }: { h: HistoryItem }) {
  const c = useColors();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 6, top: 6, right: 6, flexDirection: 'row' }}>
      <View style={{ maxWidth: '100%', paddingHorizontal: 6, height: 20, justifyContent: 'center', borderRadius: 10, backgroundColor: c.surfaceOverArt }}>
        <T v="small" numberOfLines={1} style={{ fontFamily: font.semi, fontSize: 11, lineHeight: 14 }}>
          {pickLabel(h)}
        </T>
      </View>
    </View>
  );
}

/** Your rating in the star color, then the others' in mint. Only the lines that exist are drawn. */
export function TileRatings({ h }: { h: HistoryItem }) {
  const c = useColors();
  const mine = yourRating(h);
  const others = othersRating(h);
  return (
    <>
      {mine ? (
        <Line label="You">
          <Stars value={mine} size={12} who="You" />
        </Line>
      ) : null}
      {others?.kind === 'one' ? (
        <Line label={others.name}>
          <Stars value={others.rating} size={12} color={c.mint} who={others.name} />
        </Line>
      ) : null}
      {others?.kind === 'average' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }} accessible accessibilityLabel={`Average rating ${others.average.toFixed(1)} from ${others.count} people`}>
          <Star size={12} filled color={c.mint} outline={c.border} />
          <T v="small" style={{ fontFamily: font.semi }}>
            {others.average.toFixed(1)}
          </T>
          <T v="small" soft>
            ({others.count})
          </T>
        </View>
      ) : null}
    </>
  );
}

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 2 }}>
      {children}
      {/* Under the stars, not beside them: a tile is a third of the screen, and beside five stars a name like "Kristen" was cut to "Kris...". */}
      <T v="small" soft numberOfLines={2}>
        {label}
      </T>
    </View>
  );
}
