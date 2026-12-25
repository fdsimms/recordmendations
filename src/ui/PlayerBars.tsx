/**
 * The bar for whatever is playing in the app. The root layout draws it over the pages; a screen that
 * opens as a modal covers that one on the phone, so it draws its own (`ModalPlayerBars`).
 */
import React from 'react';
import { Platform } from 'react-native';
import { AppleMiniPlayer } from './AppleMiniPlayer';
import { MiniPlayer } from './MiniPlayer';

export function PlayerBars() {
  return (
    <>
      <MiniPlayer />
      <AppleMiniPlayer />
    </>
  );
}

/** For a modal screen. On the web the root's bar already sits over a modal. */
export const ModalPlayerBars = () => (Platform.OS === 'web' ? null : <PlayerBars />);
