/** A pick that hasn't been opened: what it's wrapped in, and how to open it. It never says which album it is. */
import React, { useRef } from 'react';
import { AccessibilityInfo, PixelRatio, useWindowDimensions, View } from 'react-native';
import { artworkAt } from '../../../shared/links';
import { aNoun, type Delivery } from '../../../shared/types';
import type { Wrap } from '../../../shared/wrap';
import { useMe } from '../../lib/session';
import { useReduceMotion } from '../../lib/useReduceMotion';
import { open } from '../../lib/wrapped';
import { Button, T } from '../kit';
import { space, useColors } from '../theme';
import { flyCover, type Place } from './Flight';
import { MailerWrap } from './MailerWrap';
import { paperOf } from './paper';
import { PaperWrap } from './PaperWrap';

/** As big as it gets on a desktop window. */
const BIGGEST = 380;

const HINTS: Record<Wrap, string> = { paper: 'Rip it open', mailer: 'Pull the tab across' };

export function WrappedPick({ d, wrap, onOpened }: { d: Delivery; wrap: Wrap; onOpened?: () => void }) {
  const me = useMe();
  const c = useColors();
  const still = useReduceMotion();
  const window = useWindowDimensions();
  const size = Math.min(BIGGEST, window.width - (space.xl - 4) * 2);
  const opener = useRef<(() => void) | null>(null);
  // The same picture the page will ask for, so it's already here when the page needs it.
  const art = artworkAt(d.album.artworkUrl, Math.min(1200, Math.ceil((window.width * PixelRatio.get()) / 300) * 300));
  const Wrapping = wrap === 'mailer' ? MailerWrap : PaperWrap;

  const show = (cover?: Place) => {
    if (cover && d.album.artworkUrl && !still) flyCover(d.album.artworkUrl, art ?? d.album.artworkUrl, cover);
    AccessibilityInfo.announceForAccessibility(`It's ${d.album.title} by ${d.album.artist}.`);
    void open(d);
    onOpened?.();
  };
  return (
    <View style={{ width: size, gap: space.lg, alignItems: 'center', zIndex: 1 }}>
      <View accessible accessibilityLabel={`Wrapped: ${aNoun(d.album.kind)} from ${d.from.name}.${d.note ? ` The tag says: ${d.note}` : ''}`} style={{ zIndex: 1 }}>
        <Wrapping size={size} paper={paperOf(d.from, c)} art={art} tag={{ to: me.name ?? 'you', from: d.from.name, note: d.note }} opener={opener} onOpened={show} />
      </View>
      <View style={{ alignItems: 'center' }}>
        <T v="heading" center>
          {HINTS[wrap]}
        </T>
        <Button label="Just show me" kind="ghost" small onPress={() => (still === false && opener.current ? opener.current() : show())} />
      </View>
    </View>
  );
}
