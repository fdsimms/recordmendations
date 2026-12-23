/** The Shelf's summary: a row of short stats instead of a sentence. */
import React from 'react';
import { View } from 'react-native';
import { Average } from '../ui/Average';
import { T } from '../ui/kit';
import { space } from '../ui/theme';

export function ShelfStats({ shared, average }: { shared: number; average: number | null }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.xl }}>
      <Stat value={String(shared)} label="Shared" />
      {average ? <Stat average={average} label="Avg. rating you sent" /> : null}
    </View>
  );
}

function Stat({ value, average, label }: { value?: string; average?: number; label: string }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value ?? average?.toFixed(1)}`}>
      {average ? <Average big value={average} /> : <T v="title">{value}</T>}
      <T v="small" soft>
        {label}
      </T>
    </View>
  );
}
