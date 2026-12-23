import React, { useState } from 'react';
import { Text, type TextLayoutEvent, View } from 'react-native';
import Svg, { Polygon } from 'react-native-svg';
import { CHISELS, markLine, markPad } from './marks';
import { font, useColors } from './theme';

export interface HighlightProps {
  kind: 'title' | 'artist';
  children: string;
  /** The words' size in points. */
  size: number;
  /** Makes it a heading (see `T`). */
  level?: 1 | 2;
  /** The typeface, when it isn't the usual one for its kind (a song's title in a list). */
  face?: string;
}

/**
 * The old app's highlighter: one mark behind album titles, another behind artists. A title that wraps
 * is marked line by line, like a pen would, not as one block. iOS can't pad a background around each
 * line of text, so the marks are drawn behind it from where the lines landed. (`Highlight.web.tsx`
 * leaves it to CSS.)
 */
export function Highlight({ kind, children, size, level, face = kind === 'title' ? font.mark : font.condensed }: HighlightProps) {
  const c = useColors();
  const [lines, setLines] = useState<TextLayoutEvent['nativeEvent']['lines'] | null>(null);
  const pad = markPad(size);
  const color = kind === 'title' ? c.titleMark : c.artistMark;
  return (
    <View style={{ paddingHorizontal: pad }}>
      {lines?.map((l, i) => (
        <Svg key={i} width={l.width + pad * 2} height={l.height} viewBox="0 0 100 100" preserveAspectRatio="none" style={{ position: 'absolute', left: l.x, top: l.y }}>
          <Polygon points={CHISELS[(i + (kind === 'title' ? 0 : 1)) % CHISELS.length].join(' ')} fill={color} />
        </Svg>
      ))}
      <Text
        accessibilityRole={level ? 'header' : undefined}
        onTextLayout={(e) => setLines(e.nativeEvent.lines)}
        // Already as big as a title gets; growing it further would only break it over more lines.
        maxFontSizeMultiplier={1.15}
        style={{ fontFamily: face, fontSize: size, lineHeight: markLine(size, kind), letterSpacing: size * -0.02, color: lines ? (kind === 'title' ? c.onTitleMark : c.onArtistMark) : 'transparent' }}
      >
        {children}
      </Text>
    </View>
  );
}
