import React from 'react';
import { Text, View } from 'react-native';
import type { HighlightProps } from './Highlight';
import { CHISELS, markLine, markPad } from './marks';
import { font, useColors } from './theme';

/**
 * The highlighter on the web (see `Highlight.tsx`): the mark is a background on the words rather than
 * the box around them, and `clone` gives every line its own. The box starts `pad` in and the words
 * step back out by it, so a wrapped line starts under the first one.
 */
export function Highlight({ kind, children, size, level, face = kind === 'title' ? font.mark : font.condensed }: HighlightProps) {
  const c = useColors();
  const pad = markPad(size);
  const points = CHISELS[kind === 'title' ? 0 : 1].join(' ');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="${points}" fill="${kind === 'title' ? c.titleMark : c.artistMark}"/></svg>`;
  const mark = {
    backgroundImage: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
    // The words' own box is a little taller than a line, which would lay each mark over the one above.
    backgroundSize: '100% 95%',
    backgroundPosition: '0 100%',
    backgroundRepeat: 'no-repeat',
    paddingHorizontal: pad,
    marginLeft: -pad,
    boxDecorationBreak: 'clone',
    WebkitBoxDecorationBreak: 'clone',
  } as object;
  return (
    <View style={{ paddingHorizontal: pad }}>
      <Text
        accessibilityRole={level ? 'header' : undefined}
        aria-level={level}
        style={{ fontFamily: face, fontSize: size, lineHeight: markLine(size, kind), letterSpacing: size * -0.02, color: kind === 'title' ? c.onTitleMark : c.onArtistMark }}
      >
        <Text style={mark}>{children}</Text>
      </Text>
    </View>
  );
}
