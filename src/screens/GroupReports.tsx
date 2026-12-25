import { router } from 'expo-router';
import React, { useState } from 'react';
import { recPath } from '../../shared/recPath';
import { REPORT_REASONS, type GroupReport } from '../../shared/types';
import { messageOf, post } from '../lib/api';
import { notify } from '../lib/confirm';
import { invalidate, useApi } from '../lib/useApi';
import { Button, Card, Row, Section, T } from '../ui/kit';
import { space } from '../ui/theme';

const WHAT = { comment: 'A comment', review: 'A note', rec: 'An album', person: 'A person' } as const;

/** Why what was written isn't here, for something this admin can't see in the club yet either. */
const WAITS = {
  album: "This is about something that hasn't reached you, so what was written isn't shown.",
  opening: "This is about a pick you haven't opened. Open it to see what was written.",
  rating: "This is about a pick you haven't rated. Submit your rating to see what was written.",
  listening: "This is about a pick you haven't listened to. Mark it as listened to see what was written.",
} as const;

/** A group's open reports, for its admins. Nothing shows until someone has reported something. */
export function GroupReports({ groupId }: { groupId: string }) {
  const { data, setData } = useApi<GroupReport[]>(`/groups/${groupId}/reports`);
  const [handling, setHandling] = useState<string | null>(null);
  if (!data?.length) return null;
  return (
    <Section title="Reports">
      {data.map((r) => (
        <Card key={r.id} style={{ gap: space.sm }}>
          <T>
            {WHAT[r.kind]} {r.about ? `from ${r.about.name}` : ''}
          </T>
          <T v="small" soft>
            {REPORT_REASONS.find((x) => x.value === r.reason)?.label}
          </T>
          {r.waitsFor ? <T>{WAITS[r.waitsFor]}</T> : null}
          {r.excerpt ? <T selectable>{r.excerpt}</T> : null}
          {r.details ? (
            <T v="small" soft>
              {r.details}
            </T>
          ) : null}
          <T v="small" soft>
            {new Date(r.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          </T>
          <Row wrap>
            {r.waitsFor && r.recId ? <Button label="Open it" kind="secondary" small onPress={() => router.push(recPath(r.recId!))} /> : null}
            <Button
              label="Mark as handled"
              kind="secondary"
              small
              busy={handling === r.id}
              disabled={!!handling && handling !== r.id}
              onPress={async () => {
                setHandling(r.id);
                try {
                  setData(await post<GroupReport[]>(`/groups/${groupId}/reports/${r.id}/resolve`));
                  invalidate();
                } catch (e) {
                  notify("Couldn't update the report", messageOf(e));
                } finally {
                  setHandling(null);
                }
              }}
            />
          </Row>
        </Card>
      ))}
      <T v="small" soft>
        Someone reported these. You can remove a person in the list above. Nobody is told who reported.
        {data.some((r) => r.waitsFor) ? " We read every report too, including what isn't shown here." : ''}
      </T>
    </Section>
  );
}
