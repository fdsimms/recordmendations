/** Settings, Apple Music: the two switches for reading what you play. iPhone only (see src/lib/appleMusic.ts). */
import React from 'react';
import { Card, Section, Toggle } from '../ui/kit';
import { messageOf } from '../lib/api';
import { appleMusicAccess, appleMusicAvailable, askAppleMusic, DENIED_COPY, useSuggestFromMusic } from '../lib/appleMusic';
import { notify } from '../lib/confirm';
import { syncListening } from '../lib/listeningSync';
import { useMe, useSession } from '../lib/session';
import { space } from '../ui/theme';

export function AppleMusicSettings() {
  const me = useMe();
  const { updateMe } = useSession();
  const [suggest, setSuggest] = useSuggestFromMusic();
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
          hint="People in your groups can see the albums you play most, to help them pick for you. Turn it off and they're deleted."
          value={me.shareListening}
          onChange={(on) => void share(on)}
        />
      </Card>
    </Section>
  );
}
