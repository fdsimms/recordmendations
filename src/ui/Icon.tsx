import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

/** The app's icons, drawn once so they look the same on the phone and the web. 24-unit grid, 2-unit strokes. */
const PATHS = {
  disc: null,
  send: 'M21 3 10.5 13.5 M21 3l-6.5 18-4-8.5L2 8.5 21 3z',
  queue: 'M4 6h16 M4 12h16 M4 18h10',
  queueAdd: 'M4 6h16 M4 12h10 M4 18h8 M18 14v6 M15 17h6',
  grip: 'M4 8h16 M4 12h16 M4 16h16',
  plus: 'M12 5v14 M5 12h14',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  arrowLeft: 'M19 12H5 M11 6l-6 6 6 6',
  chevronUp: 'M6 15l6-6 6 6',
  chevronDown: 'M6 9l6 6 6-6',
  check: 'M5 12.5l4.5 4.5L19 7',
  heart: 'M12 20s-7-4.4-9.2-8.8A5.2 5.2 0 0 1 12 6.1a5.2 5.2 0 0 1 9.2 5.1C19 15.6 12 20 12 20z',
  chat: 'M20 11.5a7.5 7.5 0 0 1-10.9 6.7L4 19.5l1.3-4.6A7.5 7.5 0 1 1 20 11.5z',
  external: 'M14 4h6v6 M20 4l-9 9 M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5',
  trash: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
  share: 'M12 3v12 M7 8l5-5 5 5 M5 13v7h14v-7',
  close: 'M6 6l12 12 M18 6L6 18',
  filter: 'M4 7h16 M7 12h10 M10 17h4',
  search: null,
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  note: null,
  lyrics: 'M4 5h16v11h-7l-4.5 4v-4H4z M9.6 8.6c-1.4.4-1.9 1.3-1.9 3.2h2.2v-2 M15.4 8.6c-1.4.4-1.9 1.3-1.9 3.2h2.2v-2',
  clock: null,
  more: null,
  edit: 'M4 20h4L19 9l-4-4L4 16v4z M13.5 6.5l4 4',
  people: null,
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l2 2H4l2-2z M10 20a2 2 0 0 0 4 0',
  copy: 'M9 9h11v11H9z M5 15H4V4h11v1',
  play: 'M8 5v14l11-7z',
  pause: 'M7 5h3v14H7z M14 5h3v14h-3z',
  skipNext: 'M5 5v14l10-7z M18 5v14',
  skipPrevious: 'M19 5v14L9 12z M6 5v14',
  print: 'M7 9V3h10v6 M7 17H4v-7h16v7h-3 M7 14h10v7H7z',
  signOut: 'M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5 M16 8l4 4-4 4 M20 12H9',
  gear: null,
  lock: 'M5 11h14v10H5z M8 11V8a4 4 0 0 1 8 0v3',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 24, color, strokeWidth = 2, fill }: { name: IconName; size?: number; color: string; strokeWidth?: number; fill?: string }) {
  const common = { stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  let body: React.ReactNode;
  switch (name) {
    case 'disc':
      body = (
        <>
          <Circle cx={12} cy={12} r={9} {...common} />
          <Circle cx={12} cy={12} r={2.5} {...common} fill={fill ?? 'none'} />
          <Path d="M12 6.5a5.5 5.5 0 0 1 5.5 5.5" {...common} />
        </>
      );
      break;
    case 'people':
      body = (
        <>
          <Circle cx={9} cy={8} r={3.5} {...common} />
          <Path d="M2.5 20c0-3.5 3-5.5 6.5-5.5s6.5 2 6.5 5.5 M16 4.8a3.5 3.5 0 0 1 0 6.4 M18 14.8c2 .7 3.5 2.4 3.5 5.2" {...common} />
        </>
      );
      break;
    case 'search':
      body = (
        <>
          <Circle cx={11} cy={11} r={7} {...common} />
          <Path d="M20 20l-4-4" {...common} />
        </>
      );
      break;
    case 'note':
      body = (
        <>
          <Path d="M9 18V5l11-2v13" {...common} />
          <Circle cx={6} cy={18} r={3} {...common} fill={fill ?? 'none'} />
          <Circle cx={17} cy={16} r={3} {...common} fill={fill ?? 'none'} />
        </>
      );
      break;
    case 'clock':
      body = (
        <>
          <Circle cx={12} cy={12} r={9} {...common} />
          <Path d="M12 7v5l3.5 2" {...common} />
        </>
      );
      break;
    case 'gear':
      body = (
        <>
          <Path d="M4 7h8 M18 7h2 M4 17h2 M12 17h8" {...common} />
          <Circle cx={15} cy={7} r={2.5} {...common} />
          <Circle cx={9} cy={17} r={2.5} {...common} />
        </>
      );
      break;
    case 'more':
      body = (
        <>
          {[5, 12, 19].map((x) => (
            <Circle key={x} cx={x} cy={12} r={1.6} fill={color} />
          ))}
        </>
      );
      break;
    default:
      body = <Path d={PATHS[name] as string} {...common} fill={fill ?? 'none'} />;
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {body}
    </Svg>
  );
}

/** A five-point star, filled or outlined: the rating's mark. */
export function Star({ size = 24, filled, color, outline }: { size?: number; filled: boolean; color: string; outline: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M12 2.8l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17.1l-5.7 3.2 1.2-6.4-4.7-4.4 6.4-.8z"
        fill={filled ? color : 'none'}
        stroke={filled ? color : outline}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
    </Svg>
  );
}
