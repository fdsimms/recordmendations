/** Settings, Apple Music: the two switches for reading what you play, and the one for the playlist of favorites. iPhone only (see src/lib/appleMusic.ts). */
import React from 'react';
import { Card, Section, Toggle } from '../ui/kit';
import { messageOf } from '../lib/api';
import { appleMusicAccess, appleMusicAvailable, askAppleMusic, DENIED_COPY, useSuggestFromMusic } from '../lib/appleMusic';
import { notify } from '../lib/confirm';
import { playlistAvailable, useFavoritesPlaylist } from '../lib/favoritesPlaylist';
import { syncListening } from '../lib/listeningSync';
import { useMe, useSession } from '../lib/session';
import { space } from '../ui/theme';

export function AppleMusicSettings() {
  const me = useMe();
  const { updateMe } = useSession();
  const [suggest, setSuggest] = useSuggestFromMusic();
  const [playlist, setPlaylist] = useFavoritesPlaylist();
  if (!appleMusicAvailable) return null;

  /** iOS's permission, asked the first time either switch goes on. False (and says why) if it isn't given. */
  const allowed = async () => {
    const access = appleMusicAccess() === 'authorized' ? 'authorized' : await askAppleMusic();
    if (access !== 'authorized') notify("Couldn't use Apple Music", DENIED_COPY);
    return access === 'authorized';
  };

  const share = async (on: boolean) => {
    try {
      if (on && !(await allowed())) return;
      await updateMe({ shareListening: on });
      if (on && !(await syncListening(true))) notify("Couldn't read your Apple Music", "Sharing is on, but your albums couldn't be read yet. They'll be sent the next time you open the app.");
    } catch (e) {
      notify("Couldn't save that", messageOf(e));
    }
  };

  return (
    <Section title="Apple Music">
      <Card style={{ gap: space.lg }}>
        <Toggle
          label="Suggest albums from my Apple Music"
          hint="Shows the albums you play most when you pick one to send. This stays on your phone."
          value={!!suggest}
          onChange={async (on) => {
            if (on && !(await allowed())) return;
            await setSuggest(on);
          }}
        />
        <Toggle
          label="Share what I'm playing"
          hint="People in your clubs can see the albums you play most, to help them pick for you. Turn it off and they're deleted."
          value={me.shareListening}
          onChange={(on) => void share(on)}
        />
        {playlistAvailable ? (
          <Toggle
            label="Add favorites to a playlist"
            hint="Songs you favorite from now on go in a Recordmendations playlist in Apple Music. Taking a favorite away takes the song out."
            value={playlist}
            onChange={async (on) => {
              try {
                if (on && !(await allowed())) return;
                await setPlaylist(on);
              } catch (e) {
                notify("Couldn't make the playlist", messageOf(e));
              }
            }}
          />
        ) : null}
      </Card>
    </Section>
  );
}
