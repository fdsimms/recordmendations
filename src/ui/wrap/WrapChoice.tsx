/** What to wrap a pick in, each choice shown small: the paper is the sender's own color and emoji. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { WRAP_NAMES, WRAPS, type Wrap } from '../../../shared/wrap';
import { useMe } from '../../lib/session';
import { font, radius, space, useColors, wrapping } from '../theme';
import { tap, T } from '../kit';
import { picked } from '../picked';
import { Board } from './MailerWrap';
import { Bow, PaperFace, paperOf, Ribbon, type Paper } from './paper';

const SWATCH = 72;

export function WrapChoice({ value, onChange }: { value: Wrap; onChange: (w: Wrap) => void }) {
  const c = useColors();
  const me = useMe();
  const paper = paperOf({ name: me.name ?? '', avatar: me.avatar }, c);
  return (
    <View style={{ gap: space.md }}>
      <T level={2} v="label">
        Wrapping
      </T>
      <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', gap: space.sm }}>
        {WRAPS.map((w) => {
          const on = w === value;
          return (
            <Pressable
              key={w}
              accessibilityRole="radio"
              accessibilityLabel={WRAP_NAMES[w]}
              {...picked(on)}
              onPress={() => {
                tap();
                onChange(w);
              }}
              style={({ pressed }) => ({
                flex: 1,
                alignItems: 'center',
                gap: space.sm,
                padding: space.md,
                borderRadius: radius.md,
                backgroundColor: c.surface,
                borderWidth: 1,
                borderColor: on ? c.accent : c.border,
                // The second pixel of the chosen one's edge is an outline, so choosing it moves nothing.
                boxShadow: on ? `0 0 0 1px ${c.accent}` : undefined,
                opacity: pressed ? 0.8 : 1,
              })}
            >
              {w === 'paper' ? <SmallPaper paper={paper} /> : <SmallMailer color={paper.color} />}
              <T v="small" center style={{ fontFamily: font.semi }}>
                {WRAP_NAMES[w]}
              </T>
            </Pressable>
          );
        })}
      </View>
      <T v="small" soft>
        It arrives wrapped, with your note on the front. They open it to see what you picked.
      </T>
    </View>
  );
}

function SmallPaper({ paper }: { paper: Paper }) {
  return (
    <View style={{ width: SWATCH, height: SWATCH }}>
      <PaperFace paper={paper} size={SWATCH} />
      <View style={{ position: 'absolute', left: SWATCH / 2 - 4, top: 0 }}>
        <Ribbon paper={paper} width={8} height={SWATCH} />
      </View>
      <View style={{ position: 'absolute', left: 0, top: 22 }}>
        <Ribbon paper={paper} width={SWATCH} height={8} />
      </View>
      <View style={{ position: 'absolute', left: SWATCH / 2 - 20, top: 12 }}>
        <Bow paper={paper} width={40} />
      </View>
    </View>
  );
}

function SmallMailer({ color }: { color: string }) {
  return (
    <View style={{ width: SWATCH, height: SWATCH }}>
      <Board width={SWATCH} height={SWATCH} />
      <View style={{ position: 'absolute', left: 0, right: 0, top: 13, height: 8, backgroundColor: wrapping.kraftInside }} />
      <View style={{ position: 'absolute', left: -4, top: 11, width: 14, height: 12, borderRadius: 3, backgroundColor: wrapping.ribbon.main }} />
      <View style={{ position: 'absolute', right: 7, top: 28, width: 14, height: 17, borderWidth: 2, borderColor: wrapping.stamp, backgroundColor: color }} />
      <View style={{ position: 'absolute', left: 8, top: 52, width: 34, height: 3, borderRadius: 2, backgroundColor: wrapping.onKraft, opacity: 0.6 }} />
      <View style={{ position: 'absolute', left: 8, top: 59, width: 24, height: 3, borderRadius: 2, backgroundColor: wrapping.onKraft, opacity: 0.6 }} />
    </View>
  );
}
