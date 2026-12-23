import { router } from 'expo-router';
import React from 'react';
import { Platform, View } from 'react-native';
import { useSession } from '../lib/session';
import { Avatar, T } from './kit';
import { Menu } from './Menu';
import { space } from './theme';
import { reach, Touch } from './Touch';

const BUTTON = 36;

/**
 * Your picture in the corner of a tab's page, the way a site has it. Tapping it opens a small menu
 * under the button: who you're signed in as, your profile, Settings and Sign out. Placed by `Screen`
 * (`account`) on the phone and by `WebTabs` on the web.
 */
export function AccountButton() {
  const { me, signOut } = useSession();
  if (!me) return null;
  return (
    <Menu
      button={({ ref, onPress, open }) => (
        <Touch ref={ref} accessibilityRole="button" accessibilityLabel="Your account" aria-expanded={open} hitSlop={reach(BUTTON)} onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
          <Avatar name={me.name} look={me.avatar} size={BUTTON} />
        </Touch>
      )}
      headerHeight={72}
      header={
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
      }
      entries={[
        { icon: 'people', label: 'Your profile', apart: true, onPress: () => router.push(`/person/${me.id}`) },
        { icon: 'gear', label: 'Settings', onPress: () => router.navigate('/settings') },
        { icon: 'signOut', label: 'Sign out', apart: true, onPress: () => void signOut() },
      ]}
    />
  );
}

/** What a tab's page gives `Screen`'s `corner`: nothing on the web, where `WebTabs` has the button in its row. */
export const accountCorner = Platform.OS === 'web' ? undefined : <AccountButton />;
