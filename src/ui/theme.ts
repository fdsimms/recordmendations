import { useWindowDimensions } from 'react-native';
import type { AvatarLook } from '../../shared/avatar';
import { useScheme } from './appearance';

/**
 * The design tokens. Every color, size and gap comes from here, never a literal in a screen.
 *
 * The old app's spirit, grown up: warm record-store paper, deep plum ink, and the two highlighter
 * colors it used behind titles (mint) and artists (pink). Highlights always carry dark ink, in both
 * themes, since they're bright in both.
 */
const light = {
  bg: '#FBF6EC',
  surface: '#FFFFFF',
  /** A card over `ArtGlow`: the surface, letting a little of the album's light through. */
  surfaceOverArt: 'rgba(255, 255, 255, 0.82)',
  fill: '#F2EADB',
  ink: '#221C2E',
  inkSoft: '#5E566B',
  /** Outlines and small icons only: too faint to read as text. */
  inkFaint: '#8C8497',
  /** An empty field's example, fainter than what's typed but still 4.5 to 1. */
  placeholder: '#746B80',
  border: '#E6DCCB',
  accent: '#A12BB0',
  onAccent: '#FFFFFF',
  primary: '#221C2E',
  onPrimary: '#FBF6EC',
  danger: '#B83A28',
  mint: '#3DDBAE',
  pink: '#F08CFF',
  highlightInk: '#221C2E',
  star: '#D94FD9',
  /** Other people's stars, so yours stand apart from theirs. */
  starOther: '#B87A0A',
  record: '#18141F',
  recordGroove: '#2E2838',
  recordRim: '#18141F',
  artEdge: 'rgba(34, 28, 46, 0.1)',
  // The hero cover's glow is a blurred copy of the cover itself; the page behind it is lit by another.
  coverGlowOpacity: 0.55,
  // Blended by color only: the page keeps its own lightness and takes the cover's hue, so a dark
  // cover no longer turns the cream page gray, and a gray one leaves it as it is.
  ambientOpacity: 0.45,
  ambientBlend: 'color' as 'color' | 'normal',
  /** The wash behind a shelf tile: lighter than the page's, since text sits right on it. */
  tileWashOpacity: 0.4,
  scrim: 'rgba(20, 14, 28, 0.45)',
  /** The full-screen cover view is dark in both schemes, so the picture is the only thing lit. */
  lightbox: 'rgba(0, 0, 0, 0.94)',
  onLightbox: '#FFFFFF',
  /** Under what floats over the page (a toast, a dialog); nothing else gets a shadow. */
  float: '0 10px 30px rgba(34, 28, 46, 0.18)',
};

const dark: typeof light = {
  bg: '#15111C',
  surface: '#201A29',
  surfaceOverArt: 'rgba(32, 26, 41, 0.72)',
  fill: '#2A2335',
  ink: '#F6EFE2',
  inkSoft: '#B9B0C5',
  inkFaint: '#857C93',
  placeholder: '#948BA2',
  border: '#352D43',
  accent: '#EE8BFF',
  onAccent: '#15111C',
  primary: '#F6EFE2',
  onPrimary: '#15111C',
  danger: '#FF7F6B',
  mint: '#34C79D',
  pink: '#D978EA',
  highlightInk: '#15111C',
  star: '#EE8BFF',
  starOther: '#F2B84B',
  record: '#352C44',
  recordGroove: '#54496A',
  recordRim: '#9A8FB0',
  // The cover gets a light hairline, and its glow is stronger than in light, where a shadow would vanish.
  artEdge: 'rgba(255, 255, 255, 0.18)',
  coverGlowOpacity: 0.8,
  // Text sits right on this one (Today's date and labels), so a white cover must leave ink readable over it.
  ambientOpacity: 0.35,
  ambientBlend: 'normal',
  tileWashOpacity: 0.3,
  scrim: 'rgba(0, 0, 0, 0.6)',
  lightbox: 'rgba(0, 0, 0, 0.94)',
  onLightbox: '#FFFFFF',
  float: '0 10px 30px rgba(0, 0, 0, 0.5)',
};

export type Colors = typeof light;

export function useColors(): Colors {
  return useScheme() === 'dark' ? dark : light;
}

export const font = {
  display: 'BricolageGrotesque_800ExtraBold',
  heading: 'BricolageGrotesque_700Bold',
  semi: 'BricolageGrotesque_600SemiBold',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 14, lg: 22, pill: 999 };
export const size = { display: 34, title: 26, heading: 19, body: 16, small: 14, tiny: 12 };

/** The widest a column of content gets on a big screen (the web app on a laptop). */
export const READABLE = 620;

/** The widest the pages that use two columns get (Today, Shelf), and the window width from which they do. */
export const WIDE = 1040;
export const WIDE_FROM = 800;

/** Whether the window is wide enough for the desktop layout (a laptop, not a phone's browser). */
export function useIsWide(): boolean {
  return useWindowDimensions().width >= WIDE_FROM;
}

/** A person's color: the one they chose, else one from their name, steady for the same name. */
export function personColor(name: string, look: AvatarLook | undefined, c: Colors): string {
  if (look?.color) return look.color;
  const options = [c.mint, c.pink, '#FFC45C', '#8FB8FF', '#FF9E7A'];
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return options[h % options.length];
}
