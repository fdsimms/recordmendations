/**
 * Drawing part of a page in an album's own colors. `AlbumTheme` puts them around whatever is inside
 * it, where `useColors` finds them. What sits outside a page but over it (the web's navigation, the
 * mini player, the phone's status bar) follows the page on screen: the page says what it looks like
 * with `usePageLook`, and they read it.
 */
import { useFocusEffect } from 'expo-router';
import { StatusBar, type StatusBarStyle } from 'expo-status-bar';
import React, { useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import { albumPalette, type CoverColors, isDark } from '../../shared/albumColors';
import { useScheme } from './appearance';
import { AlbumColorsContext, type Colors, schemes } from './theme';

/** An album's colors in the scheme that's on, or null when its cover hasn't been read: the page then keeps the app's own. */
export function useAlbumColors(cover: CoverColors | null | undefined, /** For a page that is dark whatever the scheme: a TV's room. */ always?: 'dark'): Colors | null {
  const own = useScheme();
  const scheme = always ?? own;
  return useMemo(() => {
    if (!cover) return always ? schemes[always] : null;
    const palette = albumPalette(cover, scheme);
    // What the palette doesn't name (shadows, edges) comes from the scheme the page looks like: a dark cover makes a dark page in the light scheme too.
    return { ...schemes[isDark(palette.bg) ? 'dark' : 'light'], ...palette };
  }, [cover, scheme, always]);
}

export function AlbumTheme({ colors, children }: { colors: Colors | null; children: React.ReactNode }) {
  return <AlbumColorsContext value={colors}>{children}</AlbumColorsContext>;
}

// ==== The page on screen ====

interface PageLook {
  colors: Colors | null;
  /** The status bar's text, or null for the scheme's usual. */
  statusBar: StatusBarStyle | null;
}

let look: PageLook | null = null;
let owner: object | null = null;
const listeners = new Set<() => void>();
const show = (next: PageLook | null) => {
  look = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Says what this page looks like, for as long as it's the one on screen. */
export function usePageLook(colors: Colors | null, statusBar: StatusBarStyle | null) {
  const me = useRef({}).current;
  useFocusEffect(
    useCallback(() => {
      owner = me;
      show({ colors, statusBar });
      return () => {
        // The next page may have said its own already; only the one still named here takes it back.
        if (owner === me) show(null);
      };
    }, [me, colors, statusBar]),
  );
}

export const usePage = () => useSyncExternalStore(subscribe, () => look, () => look);

/** Puts the colors of the page on screen around something that isn't part of it. */
export function PageTheme({ children }: { children: React.ReactNode }) {
  return <AlbumTheme colors={usePage()?.colors ?? null}>{children}</AlbumTheme>;
}

export function PageStatusBar({ fallback }: { fallback: StatusBarStyle }) {
  return <StatusBar style={usePage()?.statusBar ?? fallback} />;
}

/** Light or dark text for the status bar: over the cover while it's at the top, over the page once it has scrolled off. */
export function statusBarOver(cover: CoverColors | null | undefined, colors: Colors | null, scrolled: boolean): StatusBarStyle | null {
  if (scrolled) return colors && (isDark(colors.bg) ? 'light' : 'dark');
  return cover ? (isDark(cover.top) ? 'light' : 'dark') : null;
}

// ==== Before a page has loaded ====

const seen = new Map<string, CoverColors | null>();
/** Today remembers its albums' colors, so opening one starts in them instead of flashing the app's own while it loads. */
export const rememberColors = (recId: string, cover: CoverColors | null | undefined) => void seen.set(recId, cover ?? null);
export const rememberedColors = (recId: string) => seen.get(recId) ?? null;
