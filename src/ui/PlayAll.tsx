/** Puts everything in "Still to listen" into Up next, and starts the first one when nothing is on. The ones still wrapped are left out, and it says so. */
import React from 'react';
import type { Delivery } from '../../shared/types';
import { pickOf } from '../../shared/upNext';
import { useBar } from '../lib/player';
import { useUpNextActions } from '../lib/upNext';
import { wrapOn } from '../lib/wrapped';
import { Button } from './kit';

export function PlayAll({ items }: { items: Delivery[] }) {
  const { on, ready } = useBar();
  const { addAll } = useUpNextActions();
  const open = items.filter((d) => !wrapOn(d));
  // With one, its own page has the button.
  if (open.length < 2) return null;
  const adding = !!on || !!ready;
  return (
    <Button
      small
      kind="secondary"
      icon={adding ? 'plus' : 'play'}
      label={adding ? 'Add all' : 'Play all'}
      accessibilityLabel={adding ? 'Add all of these to Up next' : 'Play all of these'}
      onPress={() =>
        addAll(
          open.map((d) => pickOf(d.recId, d.album)),
          items.filter((d) => wrapOn(d)).map((d) => d.from.name),
        )
      }
    />
  );
}
