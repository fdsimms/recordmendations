/** The small menu that opens beside a button: your account's (`AccountMenu`), and the "..." on a person in a club. */
import React, { useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Icon, type IconName } from './Icon';
import { Divider, T, tap } from './kit';
import { radius, space, useColors } from './theme';
import { Touch } from './Touch';

const WIDTH = 260;
/** About how tall one entry is, to tell whether the menu fits under its button. */
const ENTRY = 48;

export type MenuEntry = {
  label: string;
  onPress: () => void;
  icon?: IconName;
  /** Drawn in red: it takes something away. */
  danger?: boolean;
  /** Set apart from the ones above it by a line. */
  apart?: boolean;
};

type ButtonRef = React.RefObject<React.ComponentRef<typeof Pressable> | null>;
type Place = { right: number; top: number } | { right: number; bottom: number };

/**
 * `button` draws what opens it, given the ref and `onPress` to put on it. The menu opens under the button, or
 * above it near the bottom of the window. An entry runs once the menu has closed: on an iPhone the system
 * drops an alert or a sheet that's asked for while the menu is still on its way out.
 */
export function Menu({ button, header, headerHeight = 0, entries }: { button: (b: { ref: ButtonRef; onPress: () => void; open: boolean }) => React.ReactNode; header?: React.ReactNode; headerHeight?: number; entries: MenuEntry[] }) {
  const c = useColors();
  const ref: ButtonRef = useRef(null);
  const next = useRef<(() => void) | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [open, setOpen] = useState(false);
  const { width, height, fontScale } = useWindowDimensions();
  const show = () => {
    tap();
    ref.current?.measureInWindow((x, y, w, h) => {
      const right = Math.max(space.md, width - x - w);
      const tall = (entries.length * ENTRY + headerHeight) * fontScale + space.xl;
      const above = y + h + tall > height && y > tall;
      setPlace(above ? { right, bottom: height - y + space.sm } : { right, top: y + h + space.sm });
      setOpen(true);
    });
  };
  const run = () => {
    const go = next.current;
    next.current = null;
    go?.();
  };
  const pick = (entry: MenuEntry) => {
    tap();
    next.current = entry.onPress;
    setOpen(false);
    if (Platform.OS !== 'ios') run();
  };
  return (
    <>
      {button({ ref, onPress: show, open })}
      {place ? (
        <Modal transparent visible={open} animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)} onDismiss={run}>
          <Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={() => setOpen(false)} />
          <View style={[{ position: 'absolute', width: WIDTH, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, paddingVertical: space.sm, boxShadow: c.float }, place]}>
            {header}
            {entries.map((e) => (
              <React.Fragment key={e.label}>
                {e.apart ? <Divider /> : null}
                <Pressable
                  accessibilityRole="button"
                  onPress={() => pick(e)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: pressed ? c.fill : 'transparent' })}
                >
                  {e.icon ? <Icon name={e.icon} size={20} color={e.danger ? c.danger : c.inkSoft} /> : null}
                  <T color={e.danger ? c.danger : undefined} style={{ flex: 1 }}>
                    {e.label}
                  </T>
                </Pressable>
              </React.Fragment>
            ))}
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const DOTS = 22;
const TARGET = 44;

/** A row's less-used actions behind one "...", its dots in line with the row's right edge. */
export function MoreMenu({ label, entries }: { label: string; entries: MenuEntry[] }) {
  const c = useColors();
  return (
    <Menu
      entries={entries}
      button={({ ref, onPress, open }) => (
        <Touch
          ref={ref}
          accessibilityRole="button"
          accessibilityLabel={label}
          aria-expanded={open}
          onPress={onPress}
          style={({ pressed }) => ({ width: TARGET, height: TARGET, marginRight: (DOTS - TARGET) / 2, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', backgroundColor: open || pressed ? c.fill : 'transparent' })}
        >
          <Icon name="more" size={DOTS} color={open ? c.ink : c.inkSoft} />
        </Touch>
      )}
    />
  );
}
