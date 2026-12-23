import { NativeTabs } from 'expo-router/native-tabs';
import React from 'react';
import { usePage } from '../../ui/AlbumTheme';

/**
 * The tab bar on iPhone: the system's own (Liquid Glass on iOS 26). The web's is _layout.tsx.
 * Each tab turns off the system's automatic content insets: `Screen` (kit.tsx) already pads its
 * own top by the safe area and its bottom for the bar, so the system adding them again left a
 * status bar's height of empty space above every title.
 */
export default function TabsLayout() {
  // The open tab's icon takes the album's color while Today shows one; the system's own otherwise.
  const page = usePage();
  return (
    <NativeTabs minimizeBehavior="onScrollDown" tintColor={page?.colors?.accent}>
      <NativeTabs.Trigger disableAutomaticContentInsets name="today">
        <NativeTabs.Trigger.Label>Today</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'opticaldisc', selected: 'opticaldisc.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger disableAutomaticContentInsets name="send">
        <NativeTabs.Trigger.Label>Send</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'paperplane', selected: 'paperplane.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger disableAutomaticContentInsets name="shelf">
        <NativeTabs.Trigger.Label>Shelf</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }} />
      </NativeTabs.Trigger>
      <NativeTabs.Trigger disableAutomaticContentInsets name="settings">
        <NativeTabs.Trigger.Label>Settings</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon sf={{ default: 'gearshape', selected: 'gearshape.fill' }} />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
