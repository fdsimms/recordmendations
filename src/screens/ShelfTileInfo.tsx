/** What a shelf tile says besides the cover, title and artist: whose pick it was, and who rated it. */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { tileRows, type TileRow } from '../../shared/shelf';
import type { HistoryItem } from '../../shared/types';
import { Icon, Star } from '../ui/Icon';
import { Avatar, T } from '../ui/kit';
import { Stars } from '../ui/Stars';
import { font, personColor, useColors } from '../ui/theme';
import { PersonDot } from './PersonDot';
import { RatingPopup } from './ShelfRatingPopup';

export const pickLabel = (h: HistoryItem) => (h.direction === 'received' ? `${h.from.name}'s pick` : 'Your pick');

/** Sits on the cover's top-left corner, so the tile's text is only title, artist and ratings. */
export function PickBadge({ h }: { h: HistoryItem }) {
  const c = useColors();
  // The dot is the picker's circle color, the same one their rating circle has below.
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 6, top: 6, right: 6, flexDirection: 'row' }}>
      <View style={{ maxWidth: '100%', paddingHorizontal: 6, height: 20, flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 10, backgroundColor: c.surfaceOverArt }}>
        {h.direction === 'received' ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: personColor(h.from.name, h.from.avatar, c) }} /> : null}
        <T v="small" numberOfLines={1} style={{ flexShrink: 1, fontFamily: font.semi, fontSize: 11, lineHeight: 14 }}>
          {pickLabel(h)}
        </T>
      </View>
    </View>
  );
}

const DOT = 20;
const ROW = 32;

function rowLabel(row: TileRow): string {
  switch (row.kind) {
    case 'rated':
      return `${row.mine ? 'You' : row.rater.who.name} rated it ${row.rater.rating} out of 5. Show their review.`;
    case 'prompt':
      return "You haven't rated this yet. Show details.";
    case 'waiting':
      return `${row.who?.name ?? 'Nobody'} hasn't rated it yet. Show details.`;
    case 'hidden':
      return `${row.count === 1 ? '1 person has' : `${row.count} people have`} rated it. Hidden until you rate. Show details.`;
    case 'group':
      return `Average rating ${row.average.toFixed(1)} from ${row.raters.length} people. Show who.`;
  }
}

/** Your rating, then the others', each a circle for the person and their stars. Tapping one opens what they wrote. */
export function TileRatings({ h }: { h: HistoryItem }) {
  const rows = tileRows(h);
  const [open, setOpen] = useState<TileRow | null>(null);
  if (rows.length === 0) return null;
  return (
    <View>
      {rows.map((row, i) => (
        // The rows touch and run the tile's width, so a near miss lands on a rating and not on the album.
        <Pressable key={i} onPress={() => setOpen(row)} accessibilityRole="button" accessibilityLabel={rowLabel(row)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: ROW, opacity: pressed ? 0.7 : 1 })}>
          <RowContent row={row} />
        </Pressable>
      ))}
      {open ? <RatingPopup h={h} row={open} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}

function RowContent({ row }: { row: TileRow }) {
  const c = useColors();
  switch (row.kind) {
    case 'rated':
      return (
        <>
          <PersonDot name={row.rater.who.name} look={row.rater.who.avatar} />
          <Stars value={row.rater.rating} size={11} color={row.mine ? c.star : c.starOther} who={row.mine ? 'You' : row.rater.who.name} />
        </>
      );
    case 'prompt':
      return (
        <>
          <PersonDot name={row.who.name} dashed />
          <EmptyStars color={c.accent} />
        </>
      );
    case 'waiting':
      return (
        <>
          <PersonDot name={row.who?.name ?? null} dashed />
          <EmptyStars color={c.inkFaint} />
        </>
      );
    case 'hidden':
      return (
        <>
          <View style={{ width: DOT, height: DOT, borderRadius: DOT / 2, borderWidth: 1.5, borderStyle: 'dashed', borderColor: c.inkFaint, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="lock" size={11} color={c.inkSoft} />
          </View>
          <T v="small" soft numberOfLines={1} style={{ flexShrink: 1 }}>
            Rate to see
          </T>
        </>
      );
    case 'group':
      return (
        <>
          <View style={{ flexDirection: 'row' }}>
            {row.raters.slice(0, 3).map((r, i) => (
              <View key={r.who.id} style={{ marginLeft: i ? -6 : 0, borderRadius: 10, borderWidth: 1.5, borderColor: c.bg }}>
                <Avatar name={r.who.name} look={r.who.avatar} size={18} />
              </View>
            ))}
          </View>
          <Star size={12} filled color={c.starOther} outline={c.border} />
          <T v="small" style={{ fontFamily: font.semi }}>
            {row.average.toFixed(1)}
          </T>
          <T v="small" soft>
            ({row.raters.length})
          </T>
        </>
      );
  }
}

function EmptyStars({ color }: { color: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={11} filled={false} color={color} outline={color} />
      ))}
    </View>
  );
}
