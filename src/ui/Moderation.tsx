import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { REPORT_DETAILS_MAX, REPORT_REASONS, type Person, type ReportKind, type ReportReason } from '../../shared/types';
import { del, messageOf, post, put } from '../lib/api';
import { confirm, notify } from '../lib/confirm';
import { invalidate } from '../lib/useApi';
import { Button, Choice, ErrorNote, Field, IconButton, Row, T, Toggle } from './kit';
import { showToast } from './Toast';
import { radius, space, useColors } from './theme';

/**
 * Report or block, for anything another person wrote or sent: a comment, a note on an album, an
 * album someone sent, or a person in a group. One button opens a sheet that does both, so a screen
 * adds one line. The server decides what a block hides (server/src/blocks.ts).
 */
export type ReportTarget = { kind: ReportKind; id: string; /** For a `review`: whose note. */ userId?: string };

const WHAT: Record<ReportKind, string> = { comment: 'comment', review: 'note', rec: 'album', person: 'person' };

/** Asks first, then blocks. The blocked person isn't told. `onStart` is called once they've said yes, for a spinner. */
export async function blockPerson(person: Person, onStart?: () => void): Promise<boolean> {
  const ok = await confirm(`Block ${person.name}?`, "You won't see their comments, notes or albums, and they aren't told. You can unblock them in Settings.", 'Block');
  if (!ok) return false;
  onStart?.();
  try {
    await put(`/blocks/${person.id}`, {});
    invalidate();
    showToast({ title: `Blocked ${person.name}`, message: "You won't see anything from them." });
    return true;
  } catch (e) {
    notify("Couldn't block them", messageOf(e));
    return false;
  }
}

export async function unblockPerson(person: Person): Promise<void> {
  try {
    await del(`/blocks/${person.id}`);
    invalidate();
  } catch (e) {
    notify("Couldn't unblock them", messageOf(e));
  }
}

/**
 * A quiet "more" button that opens the report sheet: a flag on every name read as something already
 * reported, and was more than a small group's page needed to carry. `who` is the person it's about, whose name the sheet uses.
 * `onBlocked` runs once they've been blocked, for a screen whose own content just went away (the
 * page of an album they sent).
 */
export function ReportButton({ target, who, onBlocked }: { target: ReportTarget; who: Person; onBlocked?: () => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon="more" size={18} color={c.inkFaint} label={`Report or block ${who.name}`} onPress={() => setOpen(true)} />
      {open ? <ReportSheet target={target} who={who} onBlocked={onBlocked} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

/** The sheet itself, for a screen that opens it from a menu (`ClubMembers`). */
export function ReportSheet({ target, who, onClose, onBlocked }: { target: ReportTarget; who: Person; onClose: () => void; onBlocked?: () => void }) {
  const c = useColors();
  const what = WHAT[target.kind];
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocking, setBlocking] = useState(false);

  const send = async () => {
    if (!reason) return;
    setBusy(true);
    setError(null);
    try {
      await post('/reports', { ...target, reason, details });
      if (alsoBlock) await put(`/blocks/${who.id}`, {});
      invalidate();
      onClose();
      if (alsoBlock) onBlocked?.();
      showToast({ title: 'Report sent', message: alsoBlock ? `You won't see anything from ${who.name} anymore.` : "Thanks for telling us. We'll look into it." });
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  };

  return (
    <Modal transparent visible animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable accessibilityLabel="Cancel" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        <ScrollView contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }} keyboardShouldPersistTaps="handled">
          <View
            style={{
              width: '100%',
              maxWidth: 440,
              gap: space.lg,
              padding: space.xl,
              borderRadius: radius.lg,
              backgroundColor: c.surface,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: c.border,
              boxShadow: c.float,
            }}
          >
            <View style={{ gap: space.xs }}>
              <T level={2} v="heading">{target.kind === 'person' ? `Report ${who.name}` : `Report this ${what}`}</T>
              <T soft>Tell us what's wrong. {who.name} isn't told who reported it.</T>
            </View>
            <Choice options={REPORT_REASONS.map((r) => ({ value: r.value, label: r.label }))} value={reason} onChange={setReason} />
            <Field label="Anything else" optional value={details} onChangeText={setDetails} multiline maxLength={REPORT_DETAILS_MAX} placeholder="e.g. They keep sending this" style={{ minHeight: 56 }} />
            <Toggle label={`Block ${who.name}`} hint="You won't see their comments, notes or albums." value={alsoBlock} onChange={setAlsoBlock} />
            {error ? <ErrorNote message={error} /> : null}
            <Row style={{ justifyContent: 'flex-end' }} wrap>
              <Button label="Cancel" kind="secondary" small onPress={onClose} />
              <Button label="Send report" kind="danger" small onPress={() => void send()} busy={busy} disabled={!reason} />
            </Row>
            <Button
              label={`Just block ${who.name}`}
              kind="ghost"
              small
              busy={blocking}
              style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
              onPress={async () => {
                if (!(await blockPerson(who, () => setBlocking(true)))) return setBlocking(false);
                onClose();
                onBlocked?.();
              }}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
