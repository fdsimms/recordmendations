import { router } from 'expo-router';
import React from 'react';
import { IconButton } from './kit';

/**
 * The left side of a modal's header. A modal has no back arrow of its own, and a page opened by a
 * reload or a link has nothing to go back to, so without this the screen has no way out.
 */
export function CloseButton() {
  return <IconButton icon="close" label="Close" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} />;
}
