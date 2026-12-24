/** The buttons that go with an episode wherever its controls are: a jump in seconds, and how fast it plays. */
import React from 'react';
import { Pressable } from 'react-native';
import { RATES, usePlayer } from '../lib/player';
import { Button, T, tap } from './kit';
import { font, radius, useColors } from './theme';

export function SpeedButton() {
  const p = usePlayer();
  const next = RATES[(RATES.indexOf(p.rate) + 1) % RATES.length];
  return <Button small kind="secondary" label={`${p.rate}x`} accessibilityLabel={`Speed ${p.rate}x. Change to ${next}x`} onPress={() => p.setRate(next)} />;
}

export function SkipButton({ label, text, onPress }: { label: string; text: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ width: 48, height: 48, borderRadius: radius.pill, borderWidth: 1, borderColor: c.border, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}
    >
      <T v="small" style={{ fontFamily: font.semi }}>
        {text}
      </T>
    </Pressable>
  );
}
