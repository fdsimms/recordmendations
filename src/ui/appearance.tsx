/**
 * Light, dark, or the device's own setting (the default), chosen in Settings and kept on this device
 * only: someone may want dark on their phone and light on a laptop. Every color comes from
 * `useColors` (theme.ts), which reads the scheme from here. On the phone the choice is also handed
 * to iOS, so the system's own pieces (the tab bar, headers, alerts, the keyboard) follow it too.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { storage } from '../lib/storage';

export type AppearanceChoice = 'system' | 'light' | 'dark';
const KEY = 'rec.appearance';

interface AppearanceState {
  choice: AppearanceChoice;
  scheme: 'light' | 'dark';
  setChoice(choice: AppearanceChoice): void;
}

const Ctx = createContext<AppearanceState | null>(null);

function applyNative(choice: AppearanceChoice) {
  if (Platform.OS !== 'web') Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);
}

export function AppearanceProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [choice, setChoiceState] = useState<AppearanceChoice>('system');

  useEffect(() => {
    void storage.get(KEY).then((saved) => {
      if (saved === 'light' || saved === 'dark') {
        setChoiceState(saved);
        applyNative(saved);
      }
    });
  }, []);

  const setChoice = useCallback((next: AppearanceChoice) => {
    setChoiceState(next);
    applyNative(next);
    void (next === 'system' ? storage.remove(KEY) : storage.set(KEY, next));
  }, []);

  // With an override set, iOS reports it as the system's scheme too, so "system" reads the real one
  // only once the override is cleared, which applyNative does.
  const scheme: 'light' | 'dark' = choice === 'system' ? (system === 'dark' ? 'dark' : 'light') : choice;
  const value = useMemo(() => ({ choice, scheme, setChoice }), [choice, scheme, setChoice]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAppearance(): AppearanceState {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAppearance outside AppearanceProvider');
  return ctx;
}

/** The scheme to draw in: the person's choice, or the device's when they haven't made one. */
export function useScheme(): 'light' | 'dark' {
  const system = useColorScheme();
  const ctx = useContext(Ctx);
  return ctx ? ctx.scheme : system === 'dark' ? 'dark' : 'light';
}
