/** What a shelf tile says besides the cover, title and artist: who sent it, that it's new, and who rated it. */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { tileRows, type TileRow } from '../../shared/shelf';
import type { HistoryItem } from '../../shared/types';
import { Average } from '../ui/Average';
import { Icon } from '../ui/Icon';
import { Avatar, T } from '../ui/kit';
import { Stars } from '../ui/Stars';
import { font, useColors } from '../ui/theme';
import { RatingPopup } from './ShelfRatingPopup';

export const pickLabel = (h: HistoryItem) => (h.direction === 'received' ? `${h.from.name}'s pick` : 'Your pick');

/** Who the pick is from, on its own line under the artist. */
export function SentBy({ h }: { h: HistoryItem }) {
  return (
    <T v="small" numberOfLines={2} style={{ fontFamily: font.semi }}>
      {h.direction === 'received' ? `From ${h.from.name}` : 'From you'}
    </T>
  );
}

/** A price-tag sticker on the corner of something you were sent and haven't played yet. */
export function NewSticker() {
  const c = useColors();
  return (
    <View pointerEvents="none" style={{ position: 'absolute', right: -7, top: -7, width: 42, height: 42, borderRadius: 21, backgroundColor: c.mint, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '9deg' }] }}>
      <T v="small" color={c.highlightInk} style={{ fontFamily: font.heading }}>
        New
      </T>
    </View>
  );
}

const DOT = 20;
const ROW = 32;

function rowLabel(row: TileRow): string {
  switch (row.kind) {
    case 'rated':
      return `${row.mine ? 'You' : row.rater.who.name} rated it ${row.rater.rating} out of 5. Show ${row.mine ? 'your' : 'their'} review.`;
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
          <Avatar name={row.rater.who.name} look={row.rater.who.avatar} size={DOT} />
          <Stars value={row.rater.rating} size={11} color={row.mine ? c.star : c.starOther} who={row.mine ? 'You' : row.rater.who.name} />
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
          <Average value={row.average} count={row.raters.length} />
        </>
      );
  }
}
