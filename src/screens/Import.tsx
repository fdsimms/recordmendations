/**
 * Bringing over the old Recordmendations: a CSV exported from its Airtable table. The file names
 * each album's Recommendee ("Frankie", "Brittany"); you say which person in the group each name is.
 */
import { router, useLocalSearchParams } from 'expo-router';
import React, { useState } from 'react';
import { View } from 'react-native';
import type { Group } from '../../shared/types';
import { messageOf, post } from '../lib/api';
import { canPickFile, pickTextFile } from '../lib/pickFile';
import { invalidate, useApi } from '../lib/useApi';
import { Button, Card, Choice, ErrorNote, Field, Loading, Screen, T } from '../ui/kit';
import { space } from '../ui/theme';

interface Preview {
  count: number;
  people: string[];
  skipped: number;
}

export function ImportScreen() {
  const { groupId } = useLocalSearchParams<{ groupId: string }>();
  const { data: groups } = useApi<Group[]>('/groups');
  const g = groups?.find((x) => x.id === groupId);
  const [csv, setCsv] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [who, setWho] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  if (!groups) return <Screen><Loading /></Screen>;
  if (!g) return <Screen><T>You're not in this group anymore.</T></Screen>;

  const read = async (text: string) => {
    setCsv(text);
    setError(null);
    setBusy(true);
    try {
      const p = await post<Preview>(`/groups/${g.id}/import/preview`, { csv: text });
      setPreview(p);
      // Guess by name: "Frankie" in the file is the member called Frankie.
      const guess: Record<string, string> = {};
      for (const n of p.people) {
        const m = g.members.find((x) => x.name.toLowerCase() === n.toLowerCase());
        if (m) guess[n] = m.id;
      }
      setWho(guess);
    } catch (e) {
      setError(messageOf(e));
      setPreview(null);
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ added: number; alreadyThere: number }>(`/groups/${g.id}/import`, { csv, people: who });
      invalidate();
      setDone(`${r.added} ${r.added === 1 ? 'album' : 'albums'} brought over${r.alreadyThere ? `, ${r.alreadyThere} already here` : ''}. Their artwork fills in over the next few minutes.`);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Screen>
        <T v="title">Done</T>
        <T>{done}</T>
        <Button label="See them on your shelf" onPress={() => router.dismissTo('/shelf')} />
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <T soft>In Airtable, open the old table, then use the view menu's "Download CSV". {canPickFile ? 'Then pick that file here.' : 'Then open the file, copy everything in it, and paste it here (or do this from the web app on a computer).'}</T>
      {canPickFile ? (
        <Button
          label="Choose the CSV file"
          kind="secondary"
          onPress={async () => {
            const text = await pickTextFile();
            if (text) await read(text);
          }}
        />
      ) : (
        <View style={{ gap: space.md }}>
          <Field value={csv} onChangeText={setCsv} placeholder="Title,Genre,Artist,Recommendee,…" multiline autoCapitalize="none" autoCorrect={false} />
          <Button label="Read it" kind="secondary" disabled={!csv.trim()} busy={busy && !preview} onPress={() => void read(csv)} />
        </View>
      )}
      {error ? <ErrorNote message={error} /> : null}
      {preview ? (
        <Card style={{ gap: space.lg }}>
          <T>
            {preview.count} {preview.count === 1 ? 'album' : 'albums'} in the file{preview.skipped ? ` (${preview.skipped} rows with no title or date are left out)` : ''}.
          </T>
          {preview.people.map((n) => (
            <View key={n} style={{ gap: space.sm }}>
              <T v="label">Who is “{n}”?</T>
              <Choice options={g.members.map((m) => ({ value: m.id as string | null, label: m.name }))} value={who[n] ?? null} onChange={(v) => setWho({ ...who, [n]: v! })} />
            </View>
          ))}
          <Button label="Bring them over" onPress={() => void run()} busy={busy} disabled={preview.people.some((n) => !who[n])} />
        </Card>
      ) : null}
    </Screen>
  );
}
