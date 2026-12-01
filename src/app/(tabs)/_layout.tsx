import { Tabs } from 'expo-router';
import React from 'react';
import { Platform } from 'react-native';
import { Icon, type IconName } from '../../ui/Icon';
import { font, useColors } from '../../ui/theme';

/** The tab bar on the web (the iPhone uses the system's, _layout.ios.tsx). */
export default function TabsLayout() {
  const c = useColors();
  const icon = (name: IconName) => ({ color, focused }: { color: unknown; focused: boolean }) => <Icon name={name} color={String(color)} size={23} strokeWidth={focused ? 2.4 : 1.8} />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.accent,
        tabBarInactiveTintColor: c.inkSoft,
        tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border, ...(Platform.OS === 'web' ? { height: 64, paddingBottom: 8 } : {}) },
        tabBarLabelStyle: { fontFamily: font.semi, fontSize: 12 },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen name="today" options={{ title: 'Today', tabBarIcon: icon('disc') }} />
      <Tabs.Screen name="send" options={{ title: 'Send', tabBarIcon: icon('send') }} />
      <Tabs.Screen name="shelf" options={{ title: 'Shelf', tabBarIcon: icon('shelf') }} />
      <Tabs.Screen name="you" options={{ title: 'You', tabBarIcon: icon('person') }} />
    </Tabs>
  );
}
