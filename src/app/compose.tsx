import React from 'react';
import { ComposeScreen } from '../screens/Compose';
import { ModalPlayerBars } from '../ui/PlayerBars';

export default function Route() {
  return (
    <>
      <ComposeScreen />
      <ModalPlayerBars />
    </>
  );
}
