/** Settings, Transcripts: the switch for showing a podcast episode's transcript (src/ui/Transcript.tsx). */
import React from 'react';
import { messageOf } from '../lib/api';
import { notify } from '../lib/confirm';
import { useMe, useSession } from '../lib/session';
import { Card, Section, Toggle } from '../ui/kit';

export function TranscriptSettings() {
  const me = useMe();
  const { updateMe } = useSession();
  return (
    <Section title="Transcripts">
      <Card>
        <Toggle
          label="Show transcripts"
          hint="An episode shows what's said in it, when its show publishes a transcript."
          value={me.showTranscripts}
          onChange={(showTranscripts) => void updateMe({ showTranscripts }).catch((e) => notify("Couldn't save that", messageOf(e)))}
        />
      </Card>
    </Section>
  );
}
