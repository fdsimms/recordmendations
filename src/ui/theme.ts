import { createContext, useContext } from 'react';
import { useWindowDimensions } from 'react-native';
import { MACHINE_BLACK } from '../../shared/albumColors';
import type { AvatarLook } from '../../shared/avatar';
import { useScheme } from './appearance';

/**
 * The design tokens. Every color, size and gap comes from here, never a literal in a screen.
 *
 * The old app's spirit, grown up: warm record-store paper, deep plum ink, and the two highlighter
 * colors it used behind titles (mint) and artists (pink). Highlights always carry dark ink, in both
 * themes, since they're bright in both.
 *
 * Today's cards and an album's own page are drawn in the cover's colors instead: `AlbumTheme` replaces the
 * tokens below for everything inside it (shared/albumColors.ts makes them), so a component only ever
 * asks `useColors`.
 */
const light = {
  bg: '#FBF6EC',
  surface: '#FFFFFF',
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
  /** The highlighter behind an album's title and its artist, and the ink on each. `mint` and `pink` stay what they are on every page (people and clubs use them); these follow the album. */
  titleMark: '#3DDBAE',
  onTitleMark: '#221C2E',
  artistMark: '#F08CFF',
  onArtistMark: '#221C2E',
  /** The body of the record player, the tape deck and the TV, and what's printed on it. */
  machine: '#F08CFF',
  onMachine: '#221C2E',
  star: '#D94FD9',
  /** Other people's stars, so yours stand apart from theirs. */
  starOther: '#B87A0A',
  record: '#18141F',
  recordGroove: '#2E2838',
  recordRim: '#18141F',
  /** The record's label, the ring on it, and what's drawn on the label. */
  recordLabel: '#F08CFF',
  recordRing: '#3DDBAE',
  onRecordLabel: '#221C2E',
  artEdge: 'rgba(34, 28, 46, 0.1)',
  // The hero cover's glow is a blurred copy of the cover itself; the page behind it is lit by another.
  coverGlowOpacity: 0.55,
  // Blended by color only: the page keeps its own lightness and takes the cover's hue, so a dark
  // cover no longer turns the cream page gray, and a gray one leaves it as it is.
  ambientOpacity: 0.45,
  ambientBlend: 'color' as 'color' | 'normal',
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
  titleMark: '#34C79D',
  onTitleMark: '#15111C',
  artistMark: '#D978EA',
  onArtistMark: '#15111C',
  machine: '#D978EA',
  onMachine: '#15111C',
  star: '#EE8BFF',
  starOther: '#F2B84B',
  record: '#352C44',
  recordGroove: '#54496A',
  recordRim: '#9A8FB0',
  recordLabel: '#D978EA',
  recordRing: '#34C79D',
  onRecordLabel: '#15111C',
  // The cover gets a light hairline, and its glow is stronger than in light, where a shadow would vanish.
  artEdge: 'rgba(255, 255, 255, 0.18)',
  coverGlowOpacity: 0.8,
  // Text sits right on this one (an album page's labels), so a white cover must leave ink readable over it.
  ambientOpacity: 0.35,
  ambientBlend: 'normal',
  scrim: 'rgba(0, 0, 0, 0.6)',
  lightbox: 'rgba(0, 0, 0, 0.94)',
  onLightbox: '#FFFFFF',
  float: '0 10px 30px rgba(0, 0, 0, 0.5)',
};

export type Colors = typeof light;

/** The app's own colors, whatever album is on the page. */
export const schemes = { light, dark };

/** The colors of the album whose part of the page this is, or null outside one (AlbumTheme.tsx). */
export const AlbumColorsContext = createContext<Colors | null>(null);

export function useColors(): Colors {
  const album = useContext(AlbumColorsContext);
  const own = schemes[useScheme()];
  return album ?? own;
}

/** What a pick comes wrapped in: paper, ribbon and cardboard, the same things in either scheme. The paper itself is its sender's color. */
export const wrapping = {
  /** The white side of the paper: a torn edge, the strip curling off, the tag. */
  inside: '#F7F1E6',
  insideLit: '#FFFFFF',
  insideShade: '#CFC5B4',
  insideDeep: '#A99F90',
  onTag: '#221C2E',
  onTagSoft: '#6B6076',
  light: '#FFFFFF',
  shade: '#1E0A32',
  /** A ribbon's own color, its folds and its shine. The second is for paper the first would vanish on. */
  ribbon: { main: '#D978EA', fold: '#B355C6', shine: '#EDA6F8' },
  otherRibbon: { main: '#34C79D', fold: '#1E9C78', shine: '#86E8CB' },
  kraft: '#CFA270',
  kraftLit: '#DDB787',
  kraftDeep: '#B98A56',
  kraftInside: '#EED6B2',
  kraftEdge: '#A87642',
  mailerDark: '#6E4A2A',
  onKraft: '#3E2712',
  stamp: '#FFFBF1',
};

/** The record player's metal, rubber and shine, the same in either scheme. Its body, its buttons and the record take the album's colors. */
export const turntable = {
  platter: '#17131D',
  platterRim: '#4B4458',
  metal: '#EDE8F3',
  metalShade: '#77708A',
  dark: MACHINE_BLACK,
  pivot: '#B9B2C4',
  pivotCap: '#D9D2E2',
  light: '#FFFFFF',
  shade: '#000000',
  /** The label that follows the needle while it's held. */
  bubble: '#FFFBF1',
  onBubble: '#221C2E',
  drop: '0 14px 28px rgba(0, 0, 0, 0.32)',
};

/** The tape deck's insides, its keys and what's written on a cassette, the same in either scheme. Its body and the cassette's shell take the album's colors. */
export const cassette = {
  /** Behind the door, and the line under it. */
  well: '#1B1420',
  shell: '#FFFFFF',
  tape: '#4B2A22',
  tapeLit: '#7A4A3C',
  tapeLine: '#6A3D31',
  hub: '#FFF8EA',
  hubMark: '#E2352B',
  screw: '#33283C',
  paper: '#FFFDF5',
  rule: '#BFD0E8',
  ink: '#23305E',
  key: '#FBEFD3',
  keyInk: '#2A2433',
  shadow: 'rgba(0, 0, 0, 0.5)',
  digit: '#F7F1E6',
  /** A pinned comment: its flag on the line, and the bubble it comes up in. */
  flag: '#FFD84D',
  onFlag: '#2B1A05',
};

/** The TV's screen, its dial and the light that comes on, the same in either scheme. */
export const television = {
  bezel: '#17111D',
  /** The tube with nothing on it. */
  glass: '#232A2A',
  glassLit: '#46504D',
  beam: '#FFFFFF',
  dial: '#F3E6D3',
  dialShade: '#B99E7C',
  dialGrip: '#D9C3A2',
  dialDark: '#2A1A16',
  tick: '#FFE3CF',
  aerial: '#C9BEDA',
  lamp: '#FFDD55',
  lampOff: '#7A6A66',
  /** The room with the lights down. */
  dim: '#000000',
};

export const font = {
  display: 'BricolageGrotesque_800ExtraBold',
  heading: 'BricolageGrotesque_700Bold',
  semi: 'BricolageGrotesque_600SemiBold',
  // The same typeface's narrow cuts, made for large sizes (assets/fonts): the marks over a cover and
  // big page titles, headings on an album's page, and what someone wrote about it.
  mark: 'BricolageRecords-Big',
  condensed: 'BricolageRecords-Mid',
  note: 'BricolageRecords-Note',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 14, lg: 22, pill: 999 };
export const size = { poster: 60, display: 34, title: 26, heading: 19, body: 16, small: 14, tiny: 12, section: 24, note: 23, track: 18 };

/** The widest a column of content gets on a big screen (the web app on a laptop). */
export const READABLE = 620;

/** The widest a tab's page gets, and the window width from which the ones with two columns use them. */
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
