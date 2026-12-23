import React, { useState } from 'react';
import { type TextLayoutEvent, View } from 'react-native';
import { T, type Variant } from './kit';
import { useColors } from './theme';

const PAD = 6;

/**
 * The old app's highlighter: mint behind album titles, pink behind artists. A title that wraps is
 * marked line by line, like a pen would, not as one block. iOS can't pad a background around each
 * line of text, so the marks are drawn behind it from where the lines landed. (`Highlight.web.tsx`
 * leaves it to CSS.)
 */
export function Highlight({ kind, children, v = 'heading', level }: { kind: 'title' | 'artist'; children: string; v?: Variant; level?: 1 | 2 }) {
  const c = useColors();
  const [lines, setLines] = useState<TextLayoutEvent['nativeEvent']['lines'] | null>(null);
  const color = kind === 'title' ? c.mint : c.pink;
  return (
    // Until the lines are known the whole box is marked, which is already right for a title on one line.
    <View style={{ paddingHorizontal: PAD, backgroundColor: lines ? undefined : color }}>
      {lines?.map((l, i) => <View key={i} style={{ position: 'absolute', left: 0, top: l.y, width: l.x + l.width + PAD * 2, height: l.height, backgroundColor: color }} />)}
      <T v={v} level={level} color={c.highlightInk} onTextLayout={(e) => setLines(e.nativeEvent.lines)}>
        {children}
      </T>
    </View>
  );
}
