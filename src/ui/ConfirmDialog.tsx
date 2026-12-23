import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { Button, Row, T } from './kit';
import { radius, space, useColors } from './theme';

/**
 * The web's "are you sure?" before something that can't be undone, drawn by the app rather than the
 * browser's own confirm box. The iPhone keeps the system alert (`confirm` in src/lib/confirm.ts).
 * Escape, a tap outside and Cancel all answer no.
 */
type Ask = { title: string; message: string; action: string; answer: (yes: boolean) => void };

let open: ((a: Ask) => void) | null = null;

export function askOnWeb(title: string, message: string, action: string): Promise<boolean> {
  return new Promise((answer) => {
    if (!open) return answer(window.confirm(`${title}\n\n${message}`));
    open({ title, message, action, answer });
  });
}

/** Mounted once, in the root layout. */
export function ConfirmHost() {
  const c = useColors();
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => {
    // A second question while one is open answers the first no, so nothing waits forever.
    const set = (a: Ask) =>
      setAsk((prev) => {
        prev?.answer(false);
        return a;
      });
    open = set;
    return () => {
      if (open === set) open = null;
    };
  }, []);
  const reply = (yes: boolean) => {
    ask?.answer(yes);
    setAsk(null);
  };
  return (
    <Modal transparent visible={!!ask} animationType="fade" onRequestClose={() => reply(false)}>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}>
        <Pressable accessibilityLabel="Cancel" onPress={() => reply(false)} style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} />
        {ask ? (
          <View
            accessibilityRole="alert"
            style={{
              width: '100%',
              maxWidth: 400,
              gap: space.md,
              padding: space.xl,
              borderRadius: radius.lg,
              backgroundColor: c.surface,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: c.border,
              boxShadow: c.float,
            }}
          >
            <T level={2} v="heading">{ask.title}</T>
            <T soft>{ask.message}</T>
            <Row style={{ justifyContent: 'flex-end', marginTop: space.md }} wrap>
              <Button label="Cancel" kind="secondary" small onPress={() => reply(false)} />
              <Button label={ask.action} kind="danger" small onPress={() => reply(true)} />
            </Row>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}
