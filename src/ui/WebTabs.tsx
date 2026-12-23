import type { Tabs } from 'expo-router';
import React from 'react';
import { Pressable, type PressableStateCallbackType, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { AccountButton } from './AccountMenu';
import { Wordmark } from './Wordmark';
import { font, size, space, useColors, useIsWide, WIDE } from './theme';

/** What a Tabs layout hands its `tabBar` (expo-router doesn't export the type by name). */
type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];

/**
 * The web's navigation: the name, then a row of text links across the top, lined up with the
 * page's column of content. On a wide window the name sits at the start of the row; on a narrow
 * one (a phone's browser) it gets a row of its own above the links, where a site's name goes.
 * (The phone app's tab bar, along the bottom with icons, is the system's; see _layout.ios.tsx.
 * On a wide window that bar read as a phone app, with its tabs miles apart.)
 * The name is also a link home to Today, the way a site's name is.
 */
export function WebTabs({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const c = useColors();
  const wide = useIsWide();
  const { width } = useWindowDimensions();
  const column = { width: '100%', maxWidth: WIDE, alignSelf: 'center', paddingHorizontal: space.xl - 4 } as const;
  const open = (key: string) => {
    const focused = state.routes[state.index]?.key === key;
    const event = emitter.emit({ type: 'tabPress', target: key, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) navigateToTab(key);
  };
  const today = state.routes.find((route) => route.name === 'today');
  const name = (wordmarkSize: number) => (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel="Recordmendations, go to Today"
      onPress={today ? () => open(today.key) : undefined}
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => ({ alignSelf: 'flex-start', opacity: state.hovered ? 0.7 : 1 })}
    >
      <Wordmark size={wordmarkSize} />
    </Pressable>
  );
  return (
    <View style={{ backgroundColor: c.bg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: c.border }}>
      {wide ? null : <View style={[column, { paddingTop: space.lg }]}>{name(22)}</View>}
      <View accessibilityRole="tablist" style={[column, { flexDirection: 'row', alignItems: 'stretch', gap: width < 360 ? space.md : space.xl }]}>
        {wide ? <View style={{ marginRight: space.lg, paddingVertical: space.sm, alignSelf: 'center' }}>{name(18)}</View> : null}
        {state.routes.map((route, index) => {
          const focused = state.index === index;
          const label = descriptors[route.key].options.title ?? route.name;
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              aria-selected={focused}
              onPress={() => open(route.key)}
              style={(state: PressableStateCallbackType & { hovered?: boolean }) => ({
                paddingVertical: space.lg,
                borderBottomWidth: 2,
                borderBottomColor: focused ? c.accent : 'transparent',
                marginBottom: -StyleSheet.hairlineWidth,
                opacity: state.hovered && !focused ? 0.7 : 1,
              })}
            >
              <Text style={{ fontFamily: font.semi, fontSize: size.body, color: focused ? c.ink : c.inkSoft }}>{label}</Text>
            </Pressable>
          );
        })}
        <View style={{ marginLeft: 'auto', alignSelf: 'center' }}>
          <AccountButton />
        </View>
      </View>
    </View>
  );
}
