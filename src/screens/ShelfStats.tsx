/** The Shelf's summary: a row of short stats instead of a sentence. */
import React from 'react';
import { View } from 'react-native';
import { T } from '../ui/kit';
import { space } from '../ui/theme';

export function ShelfStats({ shared, average }: { shared: number; average: number | null }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.xl }}>
      <Stat value={String(shared)} label="Shared" />
      {average ? <Stat value={`★ ${average.toFixed(1)}`} label="Avg. rating you sent" /> : null}
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`}>
      <T v="title">{value}</T>
      <T v="small" soft>
        {label}
      </T>
    </View>
  );
}
