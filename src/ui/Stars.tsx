import React from 'react';
import { View } from 'react-native';
import { Star } from './Icon';
import { tap } from './kit';
import { space, useColors } from './theme';
import { reach, Touch } from './Touch';

const WORDS = ['', 'Not for me', 'It was OK', 'Liked it', 'Really liked it', 'Loved it'];
export const ratingWord = (n: number | null) => (n ? WORDS[n] : 'Not rated');

/** A rating shown, or chosen when given `onChange` (tapping the current rating clears it). */
export function Stars({ value, onChange, size = 22, color, who }: { value: number | null; onChange?: (n: number | null) => void; size?: number; color?: string; who?: string }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', gap: onChange ? space.sm : 2 }} accessibilityRole={onChange ? 'adjustable' : 'text'} accessibilityLabel={`${who ? `${who} rated it` : 'Rating'}: ${ratingWord(value)}`}>
      {[1, 2, 3, 4, 5].map((n) =>
        onChange ? (
          <Touch
            key={n}
            // Half the gap to each side, so a tap between two stars picks the nearer one.
            hitSlop={{ ...reach(size), left: space.sm / 2, right: space.sm / 2 }}
            accessibilityRole="button"
            accessibilityLabel={`${n} of 5: ${WORDS[n]}`}
            onPress={() => {
              tap();
              onChange(value === n ? null : n);
            }}
          >
            <Star size={size} filled={!!value && n <= value} color={c.star} outline={c.inkFaint} />
          </Touch>
        ) : (
          <Star key={n} size={size} filled={!!value && n <= value} color={color ?? c.star} outline={c.inkFaint} />
        ),
      )}
    </View>
  );
}
