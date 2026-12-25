/**
 * The bar when nothing is on and there's something in Up next: the next pick, waiting for play. That's how a
 * video waits its turn, since only the person can start one, and where the list is after the app has been
 * closed. An album on its way to playing is here too, until Apple Music has it going.
 */
import { usePathname } from 'expo-router';
import React from 'react';
import { waitingLine } from '../../shared/upNext';
import { useBar } from '../lib/player';
import { useUpNextActions } from '../lib/upNext';
import { MiniBar, openPick } from './MiniPlayer';

export function ReadyBar() {
  const { starting, ready, next } = useBar();
  const actions = useUpNextActions();
  const path = usePathname();
  if (starting) return <MiniBar title={starting.title} artist={starting.artist} artworkUrl={starting.artworkUrl} busy playing={false} fraction={0} onOpen={() => openPick(starting.recId, path)} onToggle={() => undefined} />;
  if (!ready) return null;
  return (
    <MiniBar
      title={ready.title}
      artist={waitingLine(actions.wayOf(ready), ready.artist)}
      artworkUrl={ready.artworkUrl}
      playing={false}
      fraction={0}
      onOpen={() => openPick(ready.recId, path)}
      onToggle={() => void actions.start(ready, true)}
      forward={next.length ? { label: 'Skip to the next pick', icon: 'skipNext', onPress: actions.skipReady } : undefined}
      // The last one has nothing to skip to, so this is the way to be rid of it.
      onClose={next.length ? undefined : () => actions.remove(ready.recId)}
      closeLabel="Take it out of Up next"
    />
  );
}
