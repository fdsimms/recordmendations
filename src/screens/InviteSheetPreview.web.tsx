import React, { useState } from 'react';
import { View } from 'react-native';
import { Section } from '../ui/kit';
import { radius, useColors } from '../ui/theme';

// The sheet's page on screen: 8.5 x 11 inches at 96 per inch, plus inviteSheet.ts's 24px screen padding.
const PAGE_W = 816 + 48;
const PAGE_H = 1056 + 48;

/** The printable invite, shrunk to fit the screen, exactly as it will print. */
export function InviteSheetPreview({ html }: { html: string }) {
  const c = useColors();
  const [width, setWidth] = useState(0);
  const scale = Math.min(1, width / PAGE_W);
  return (
    <Section title="Preview">
      <View
        onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
        style={{ height: PAGE_H * scale, overflow: 'hidden', borderRadius: radius.lg, borderWidth: 1, borderColor: c.border }}
      >
        {width > 0
          ? React.createElement('iframe', {
              srcDoc: html,
              title: 'Preview of the printed invite',
              tabIndex: -1,
              // Absolute, or the column would shrink the frame to its own height before the scale applies.
              style: { position: 'absolute', top: 0, left: 0, width: PAGE_W, height: PAGE_H, border: 0, transform: `scale(${scale})`, transformOrigin: '0 0', pointerEvents: 'none' },
            })
          : null}
      </View>
    </Section>
  );
}
