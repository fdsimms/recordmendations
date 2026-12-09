import React from 'react';
import { REPORT_REASONS, type GroupReport } from '../../shared/types';
import { messageOf, post } from '../lib/api';
import { notify } from '../lib/confirm';
import { invalidate, useApi } from '../lib/useApi';
import { Button, Card, Row, Section, T } from '../ui/kit';
import { space } from '../ui/theme';

const WHAT = { comment: 'A comment', review: 'A note', rec: 'An album', person: 'A person' } as const;

/** A group's open reports, for its admins. Nothing shows until someone has reported something. */
export function GroupReports({ groupId }: { groupId: string }) {
  const { data, setData } = useApi<GroupReport[]>(`/groups/${groupId}/reports`);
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
          {r.excerpt ? <T selectable>{r.excerpt}</T> : null}
          {r.details ? (
            <T v="small" soft>
              {r.details}
            </T>
          ) : null}
          <T v="small" soft>
            {new Date(r.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          </T>
          <Row>
            <Button
              label="Mark as handled"
              kind="secondary"
              small
              onPress={async () => {
                try {
                  setData(await post<GroupReport[]>(`/groups/${groupId}/reports/${r.id}/resolve`));
                  invalidate();
                } catch (e) {
                  notify("Couldn't update the report", messageOf(e));
                }
              }}
            />
          </Row>
        </Card>
      ))}
      <T v="small" soft>
        Someone reported these. You can remove a person in the list above. Nobody is told who reported.
      </T>
    </Section>
  );
}
