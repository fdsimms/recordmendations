import { router } from 'expo-router';
import React from 'react';
import { Platform } from 'react-native';
import { IconButton } from './kit';

/**
 * The left side of a modal's header. A modal has no back arrow of its own, and a page opened by a
 * reload or a link has nothing to go back to, so without this the screen has no way out.
 */
export function CloseButton() {
  return <IconButton icon="close" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}

/**
 * The left side of a pushed page's header when there's nothing to go back to: the page was opened
 * from an email, a notification, a shared link or a reload. Without it the header is empty and the
 * page has no way out, since a pushed page shows no tabs.
 */
export function HomeButton() {
  // The same mark as the stack's own back button beside it on other pages: an arrow on the web, a chevron on iOS.
  return <IconButton icon={Platform.OS === 'web' ? 'arrowLeft' : 'chevronLeft'} label="Go to Today" onPress={() => router.replace('/')} />;
}

/**
 * Options for a page pushed over the tabs: the stack's own back arrow when there's somewhere to go
 * back to, and `HomeButton` when there isn't.
 */
export const pushedPage =
  (options: { title: string }) =>
  ({ navigation }: { navigation: { canGoBack(): boolean } }) => ({
    ...options,
    ...(navigation.canGoBack() ? {} : { headerLeft: HomeButton }),
  });
