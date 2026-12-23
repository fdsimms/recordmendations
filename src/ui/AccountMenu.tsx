import { router } from 'expo-router';
import React, { useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSession } from '../lib/session';
import { Avatar, Divider, T, tap } from './kit';
import { Icon, type IconName } from './Icon';
import { radius, space, useColors } from './theme';
import { reach, Touch } from './Touch';

const BUTTON = 36;
const MENU_WIDTH = 260;

/**
 * Your picture in the corner of a tab's page, the way a site has it. Tapping it opens a small menu
 * under the button: who you're signed in as, your profile, Settings and Sign out. Placed by `Screen`
 * (`account`) on the phone and by `WebTabs` on the web.
 */
export function AccountButton() {
  const { me } = useSession();
  const buttonRef = useRef<React.ComponentRef<typeof Pressable>>(null);
  const [anchor, setAnchor] = useState<{ top: number; right: number } | null>(null);
  const { width } = useWindowDimensions();
  if (!me) return null;
  const open = () => {
    tap();
    buttonRef.current?.measureInWindow((x, y, w, h) => setAnchor({ top: y + h + space.sm, right: Math.max(space.md, width - x - w) }));
  };
  return (
    <>
      <Touch
        ref={buttonRef}
        accessibilityRole="button"
        accessibilityLabel="Your account"
        hitSlop={reach(BUTTON)}
        onPress={open}
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      >
        <Avatar name={me.name} look={me.avatar} size={BUTTON} />
      </Touch>
      {anchor ? <AccountMenu anchor={anchor} onClose={() => setAnchor(null)} /> : null}
    </>
  );
}

/** What a tab's page gives `Screen`'s `corner`: nothing on the web, where `WebTabs` has the button in its row. */
export const accountCorner = Platform.OS === 'web' ? undefined : <AccountButton />;

function AccountMenu({ anchor, onClose }: { anchor: { top: number; right: number }; onClose: () => void }) {
  const { me, signOut } = useSession();
  const c = useColors();
  if (!me) return null;
  // Close first, then go: a page pushed while the menu is still up opens behind it.
  const go = (to: () => void) => () => {
    onClose();
    to();
  };
  return (
    <Modal transparent visible animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close menu" style={StyleSheet.absoluteFill} onPress={onClose} />
      <View
        style={{
          position: 'absolute',
          top: anchor.top,
          right: anchor.right,
          width: MENU_WIDTH,
          backgroundColor: c.surface,
          borderWidth: 1,
          borderColor: c.border,
          borderRadius: radius.md,
          paddingVertical: space.sm,
          shadowColor: '#000',
          shadowOpacity: 0.18,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 8,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md }}>
          <Avatar name={me.name} look={me.avatar} size={40} />
          <View style={{ flex: 1 }}>
            <T v="heading" numberOfLines={1}>
              {me.name}
            </T>
            <T v="small" soft numberOfLines={1}>
              {me.email}
            </T>
          </View>
        </View>
        <Divider />
        <MenuItem icon="people" label="Your profile" onPress={go(() => router.push(`/person/${me.id}`))} />
        <MenuItem icon="gear" label="Settings" onPress={go(() => router.navigate('/settings'))} />
        <Divider />
        <MenuItem icon="signOut" label="Sign out" onPress={go(() => void signOut())} />
      </View>
    </Modal>
  );
}

function MenuItem({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: space.md, backgroundColor: pressed ? c.fill : 'transparent' })}
    >
      <Icon name={icon} size={20} color={c.inkSoft} />
      <T>{label}</T>
    </Pressable>
  );
}
