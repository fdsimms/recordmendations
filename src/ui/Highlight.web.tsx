import React from 'react';
import { Text, View } from 'react-native';
import { T, type Variant } from './kit';
import { useColors } from './theme';

const PAD = 6;

/**
 * The highlighter on the web (see `Highlight.tsx`): the color is on the words rather than the box
 * around them, and `clone` gives every line its own padding. The box starts `PAD` in and the words
 * step back out by it, so a wrapped line starts under the first one.
 */
export function Highlight({ kind, children, v = 'heading', level }: { kind: 'title' | 'artist'; children: string; v?: Variant; level?: 1 | 2 }) {
  const c = useColors();
  const mark = { backgroundColor: kind === 'title' ? c.mint : c.pink, paddingHorizontal: PAD, paddingVertical: 1, marginLeft: -PAD, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' } as object;
  return (
    <View style={{ paddingHorizontal: PAD }}>
      <T v={v} level={level} color={c.highlightInk}>
        <Text style={mark}>{children}</Text>
      </T>
    </View>
  );
}
