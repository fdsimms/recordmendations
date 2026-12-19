import { Tabs } from 'expo-router';
import React from 'react';
import { WebTabs } from '../../ui/WebTabs';
import { useColors } from '../../ui/theme';

/** The navigation on the web: links across the top (the iPhone uses the system's tab bar, _layout.ios.tsx). */
export default function TabsLayout() {
  const c = useColors();
  return (
    <Tabs
      tabBar={(props) => <WebTabs {...props} />}
      screenOptions={{ headerShown: false, tabBarPosition: 'top', sceneStyle: { backgroundColor: c.bg } }}
    >
      <Tabs.Screen name="today" options={{ title: 'Today' }} />
      <Tabs.Screen name="send" options={{ title: 'Send' }} />
      <Tabs.Screen name="shelf" options={{ title: 'Shelf' }} />
      <Tabs.Screen name="groups" options={{ title: 'Clubs' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
