/**
 * The bar for whatever is playing in the app, or what's next in Up next when nothing is. The root layout draws it over the pages; a screen that
 * opens as a modal covers that one on the phone, so it draws its own (`ModalPlayerBars`). Up next itself has no bar: what's on is at its top.
 */
import { usePathname } from 'expo-router';
import React from 'react';
import { Platform } from 'react-native';
import { UP_NEXT_PATH } from '../lib/upNext';
import { AppleMiniPlayer } from './AppleMiniPlayer';
import { MiniPlayer } from './MiniPlayer';
import { ReadyBar } from './ReadyBar';

export function PlayerBars() {
  if (usePathname() === UP_NEXT_PATH) return null;
  return (
    <>
      <MiniPlayer />
      <AppleMiniPlayer />
      <ReadyBar />
    </>
  );
}

/** For a modal screen. On the web the root's bar already sits over a modal. */
export const ModalPlayerBars = () => (Platform.OS === 'web' ? null : <PlayerBars />);
