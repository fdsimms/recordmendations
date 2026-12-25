/**
 * A pick lined up for one person before its club switched to everyone getting the same one. The server holds
 * it (`isHeld` in server/src/drops.ts), since what was written with it was for that person, and this is where
 * its sender lets it go to everyone. In their queue and on its page.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { kindNoun, type Album, type Person } from '../../shared/types';
import { messageOf, patch } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { invalidate } from '../lib/useApi';
import { Button, Row, T } from './kit';
import { showToast } from './Toast';
import { space } from './theme';

export interface Held {
  id: string;
  album: Album;
  to: Person | null;
  note: string;
  meaning: string;
}

export function HeldPick({ rec, club, onSent }: { rec: Held; club: string; onSent?: () => void }) {
  const [busy, setBusy] = useState(false);
  const noun = kindNoun(rec.album.kind);
  const send = async () => {
    const wrote = !!(rec.note || rec.meaning);
    const ok = await confirm(`Send this ${noun} to everyone?`, `It goes to everyone in ${club}${wrote ? ', with what you wrote about it' : ''}.`, 'Send to everyone');
    if (!ok) return;
    setBusy(true);
    try {
      const r = await patch<{ deliveredNow: boolean }>(`/recs/${rec.id}`, { toUserId: null });
      invalidate();
      onSent?.();
      showToast({
        artworkUrl: rec.album.artworkUrl,
        wide: rec.album.kind === 'video',
        title: r.deliveredNow ? 'Sent' : 'Added to your picks',
        message: r.deliveredNow ? `This is today's ${noun} in ${club}.` : `This ${noun} goes to everyone in ${club} on your next turn.`,
      });
    } catch (e) {
      notify("Couldn't send it to everyone", messageOf(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: space.sm }}>
      <T v="small" soft>
        You picked this for {rec.to?.name ?? 'one person'}, and now everyone in {club} gets the same pick. It won't go out unless you send it to everyone.
      </T>
      <Row>
        <Button label="Send to everyone" kind="secondary" small icon="send" busy={busy} onPress={() => void send()} />
      </Row>
    </View>
  );
}
