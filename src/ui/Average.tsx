import React from 'react';
import { View } from 'react-native';
import { Star } from './Icon';
import { T } from './kit';
import { font, space, useColors } from './theme';

/**
 * An average rating, the same everywhere: a gold star, the number, and how many ratings it's from.
 * `label` puts the word "Average" in front where nothing else says so. One person's rating is
 * `Stars` instead.
 */
export function Average({ value, count, big, label }: { value: number; count?: number; big?: boolean; label?: boolean }) {
  const c = useColors();
  const number = value.toFixed(1);
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`${label ? 'Average ' : ''}${number} out of 5${count ? `, from ${count} ${count === 1 ? 'rating' : 'ratings'}` : ''}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}
    >
      {label ? (
        <T v="small" soft style={{ marginRight: space.sm - 5 }}>
          Average
        </T>
      ) : null}
      <Star size={big ? 20 : 12} filled color={c.starOther} outline={c.starOther} />
      <T v={big ? 'title' : 'small'} style={big ? undefined : { fontFamily: font.semi }}>
        {number}
      </T>
      {count ? (
        <T v="small" soft>
          ({count})
        </T>
      ) : null}
    </View>
  );
}
