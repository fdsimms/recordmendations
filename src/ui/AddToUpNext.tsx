/** "Add to Up next" on a pick's own page, beside the link to the person's service. Once it's in there it says so, and opens the list. */
import { router } from 'expo-router';
import React, { createContext, useContext } from 'react';
import { Pressable } from 'react-native';
import type { UpNextPick } from '../../shared/upNext';
import { useBar } from '../lib/player';
import { UP_NEXT_PATH, useUpNextActions } from '../lib/upNext';
import { useUpNext } from '../lib/upNextStore';
import { Icon } from './Icon';
import { T, tap } from './kit';
import { PanelRow } from './PanelRow';
import { space, useColors } from './theme';

/** The pick whose page this is. The players under it differ, and the link goes at the end of whichever it is. Anywhere else a pick plays (Today, the TV) there's none, and no link. */
export const AddablePick = createContext<UpNextPick | null>(null);

/** `panel`: a row of the panel beside the record (PlayRow.tsx), rather than an underlined link. */
export function AddToUpNext({ panel }: { panel?: boolean }) {
  const pick = useContext(AddablePick);
  return pick ? <Link pick={pick} panel={panel} /> : null;
}

function Link({ pick, panel }: { pick: UpNextPick; panel?: boolean }) {
  const c = useColors();
  const { on } = useBar();
  const { items } = useUpNext();
  const { add } = useUpNextActions();
  if (on?.recId === pick.recId) return null;
  const isIn = items.some((p) => p.recId === pick.recId);
  const label = isIn ? 'In Up next' : 'Add to Up next';
  const icon = isIn ? 'check' : 'queueAdd';
  const spoken = isIn ? 'In Up next. Open the list' : label;
  const press = () => {
    tap();
    if (isIn) router.push(UP_NEXT_PATH);
    else add(pick);
  };
  if (panel) return <PanelRow label={label} accessibilityLabel={spoken} icon={icon} line role="button" onPress={press} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={spoken}
      onPress={press}
      style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm, opacity: pressed ? 0.7 : 1 })}
    >
      <Icon name={icon} size={20} color={c.ink} />
      <T style={{ textDecorationLine: 'underline' }}>{label}</T>
    </Pressable>
  );
}
