/**
 * The pieces every screen is built from. Screens take their type, buttons, fields and cards from
 * here, so the app reads as one thing on the phone and the web.
 */
import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type Insets,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { font, personColor, radius, READABLE, size, space, useColors, useIsWide, WIDE } from './theme';
import { Icon, type IconName } from './Icon';
import type { AvatarLook } from '../../shared/avatar';
import { useMiniPlayerInset } from '../lib/player';
import type { Landing } from './Landing';
import { picked } from './picked';
import { reach, Touch } from './Touch';

// ==== Type ====

/** `poster`, `section`, `note` and `track` are the narrow cuts: the Shelf's name, headings, what someone wrote, and song titles on Today, an album's page and the Shelf. */
export type Variant = 'poster' | 'display' | 'title' | 'heading' | 'body' | 'small' | 'label' | 'section' | 'note' | 'track';

const TYPE: Record<Variant, TextStyle> = {
  poster: { fontFamily: font.mark, fontSize: size.poster, lineHeight: size.poster * 1.05, letterSpacing: -1.6 },
  display: { fontFamily: font.display, fontSize: size.display, lineHeight: size.display * 1.08, letterSpacing: -0.8 },
  title: { fontFamily: font.display, fontSize: size.title, lineHeight: size.title * 1.15, letterSpacing: -0.5 },
  heading: { fontFamily: font.heading, fontSize: size.heading, lineHeight: size.heading * 1.25, letterSpacing: -0.2 },
  section: { fontFamily: font.condensed, fontSize: size.section, lineHeight: size.section * 1.15, letterSpacing: -0.3 },
  note: { fontFamily: font.note, fontSize: size.note, lineHeight: size.note * 1.25, letterSpacing: -0.25 },
  track: { fontFamily: font.note, fontSize: size.track, lineHeight: size.track * 1.28, letterSpacing: -0.1 },
  body: { fontSize: size.body, lineHeight: size.body * 1.45 },
  small: { fontSize: size.small, lineHeight: size.small * 1.4 },
  label: { fontFamily: font.semi, fontSize: size.tiny, lineHeight: size.tiny * 1.4, letterSpacing: 1.2, textTransform: 'uppercase' },
};

/**
 * `level` makes it a heading, which VoiceOver and other screen readers can jump between: 1 for the
 * page's own title (every `poster` and `display` is one), 2 for a section or a dialog's title, 3 inside a section.
 */
export function T({
  v = 'body',
  level = v === 'display' || v === 'poster' ? 1 : undefined,
  soft,
  color,
  style,
  children,
  numberOfLines,
  center,
  selectable,
  onTextLayout,
}: {
  v?: Variant;
  level?: 1 | 2 | 3;
  soft?: boolean;
  color?: string;
  style?: StyleProp<TextStyle>;
  children: React.ReactNode;
  numberOfLines?: number;
  center?: boolean;
  selectable?: boolean;
  onTextLayout?: TextProps['onTextLayout'];
}) {
  const c = useColors();
  const base = TYPE[v];
  return (
    <Text
      accessibilityRole={level ? 'header' : undefined}
      {...(Platform.OS === 'web' && level ? { 'aria-level': level } : null)}
      selectable={selectable}
      numberOfLines={numberOfLines}
      onTextLayout={onTextLayout}
      style={[base, { color: color ?? (soft || v === 'label' ? c.inkSoft : c.ink) }, center && { textAlign: 'center' }, style]}
    >
      {children}
    </Text>
  );
}

// ==== Layout ====

/**
 * Room above a page's first line. On the web every page sits under a bar (the tab links or the
 * stack's header) and 16px read as crowding it; on the phone the tab screens start under the
 * status bar and the pushed ones under the system's header, where 16 is the usual gap.
 */
const PAGE_TOP = Platform.OS === 'web' ? space.xxl : space.lg;

/**
 * A screen's scrolling body: a centered column on wide screens, the safe area at the top when the
 * screen has no header of its own (`topInset`), and pull to refresh when given `onRefresh`.
 */
export function Screen({
  children,
  topInset,
  onRefresh,
  refreshing = false,
  contentStyle,
  keyboard,
  wide,
  backdrop,
  onScroll,
  corner,
  landing,
  bleed = false,
}: {
  children: React.ReactNode;
  /** Called with the scroll offset as the page scrolls (a header that appears once a big title has left). */
  onScroll?: (y: number) => void;
  /** Opens the page part of the way down, where a link said (`useLanding`). */
  landing?: Landing;
  /** Drawn behind the page and staying put while it scrolls (`ArtGlow`). */
  backdrop?: React.ReactNode;
  /** Sits in the page's top right corner and scrolls with it: a tab's `AccountButton`. (On the web that's in `WebTabs` instead, so pass nothing there.) */
  corner?: React.ReactNode;
  /** A page that uses the room on a desktop window: every tab, so their titles all start under the site's name. The rest stay a column. */
  wide?: boolean;
  topInset?: boolean;
  /** The page starts at the very top of the window, edge to edge, for a cover that fills it. Put everything else in a `Column`. */
  bleed?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  contentStyle?: StyleProp<ViewStyle>;
  keyboard?: boolean;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const miniPlayerInset = useMiniPlayerInset();
  // The spinner is for a pull only. `refreshing` is true for any refetch (Clear on Today's New
  // list, coming back to the tab), and iOS pushes the page down for the spinner and back up after.
  const [pulled, setPulled] = React.useState(false);
  const sawRefresh = React.useRef(false);
  if (refreshing) sawRefresh.current = true;
  else if (pulled && sawRefresh.current) {
    sawRefresh.current = false;
    setPulled(false);
  }
  const page = (
    <ScrollView
      ref={landing?.scroll}
      onContentSizeChange={landing?.settle}
      onScrollBeginDrag={landing?.release}
      style={{ flex: 1, backgroundColor: backdrop ? 'transparent' : c.bg }}
      // A screen with no header pads its own top by the safe area (`topInset`), so iOS adding the
      // same inset again is what left a gap the height of the status bar above the title.
      contentInsetAdjustmentBehavior={topInset || bleed ? 'never' : 'automatic'}
      onScroll={onScroll ? (e) => onScroll(e.nativeEvent.contentOffset.y) : undefined}
      scrollEventThrottle={onScroll ? 16 : undefined}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={keyboard ? 'interactive' : 'on-drag'}
      automaticallyAdjustKeyboardInsets={keyboard}
      refreshControl={onRefresh ? <RefreshControl refreshing={pulled && refreshing} onRefresh={() => { setPulled(true); onRefresh(); }} tintColor={c.inkSoft} /> : undefined}
      contentContainerStyle={[
        bleed ? { flexGrow: 1, paddingBottom: insets.bottom + 96 + miniPlayerInset } : {
          paddingHorizontal: space.xl - 4,
          paddingTop: (topInset ? insets.top : 0) + PAGE_TOP,
          paddingBottom: insets.bottom + 96 + miniPlayerInset,
          width: '100%',
          maxWidth: wide ? WIDE : READABLE,
          alignSelf: 'center',
          gap: space.xl,
        },
        contentStyle,
      ]}
    >
      <BleedContext value={bleed}>{children}</BleedContext>
      {/* After the children, so it draws over a full-width header row that would otherwise take its taps. */}
      {corner ? (
        <View style={{ position: 'absolute', top: (topInset || bleed ? insets.top : 0) + (bleed ? space.xs : PAGE_TOP), right: space.xl - 4 }}>
          {corner}
        </View>
      ) : null}
    </ScrollView>
  );
  if (!backdrop) return page;
  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      {backdrop}
      {page}
    </View>
  );
}

/** Whether the page around this leaves its sides to `Column`. */
const BleedContext = React.createContext(false);

/** Runs from edge to edge on a phone in a page that otherwise doesn't (`bleed` on `Screen`): a cover partway down. */
export function EdgeToEdge({ children }: { children: React.ReactNode }) {
  const already = React.useContext(BleedContext);
  const wide = useIsWide();
  if (already || wide) return <>{children}</>;
  return (
    <View style={{ marginHorizontal: -(space.xl - 4) }}>
      <BleedContext value>{children}</BleedContext>
    </View>
  );
}

/** The padded column of content under a full-width cover, on a page that's `bleed`. On any other page, which has its own padding, only a group. */
export function Column({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const bleed = React.useContext(BleedContext);
  return <View style={[{ paddingHorizontal: bleed ? space.xl - 4 : 0, gap: space.lg }, style]}>{children}</View>;
}

/**
 * Two columns side by side on a desktop window, one after the other everywhere else. With nothing
 * in `side` the main column keeps a readable width instead of stretching across the page.
 */
export function Columns({ main, side }: { main: React.ReactNode; side?: React.ReactNode }) {
  const wide = useIsWide();
  if (!wide) {
    return (
      <>
        {main}
        {side}
      </>
    );
  }
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.xxl }}>
      <View style={{ flex: side ? 3 : undefined, width: side ? undefined : '100%', maxWidth: side ? undefined : READABLE, gap: space.xl }}>{main}</View>
      {side ? <View style={{ flex: 2, gap: space.xl }}>{side}</View> : null}
    </View>
  );
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const c = useColors();
  const box: ViewStyle = { backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, padding: space.xl - 4, gap: space.lg };
  if (!onPress) return <View style={[box, style]}>{children}</View>;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [box, pressed && { opacity: 0.85 }, style]}>
      {children}
    </Pressable>
  );
}

export function Row({ children, gap = space.md, style, wrap }: { children: React.ReactNode; gap?: number; style?: StyleProp<ViewStyle>; wrap?: boolean }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, wrap && { flexWrap: 'wrap' }, style]}>{children}</View>;
}

/** `big`: the heading of Today, an album's page and the Shelf, in place of the small label. */
export function Section({ title, action, leading, big, children }: { title: string; action?: React.ReactNode; leading?: React.ReactNode; big?: boolean; children: React.ReactNode }) {
  const label = (
    <T level={2} v={big ? 'section' : 'label'} style={{ flexShrink: 1 }}>
      {title}
    </T>
  );
  return (
    <View style={{ gap: space.lg }}>
      <Row style={{ justifyContent: 'space-between' }}>
        {leading ? (
          <Row gap={space.sm} style={{ flexShrink: 1 }}>
            {leading}
            {label}
          </Row>
        ) : (
          label
        )}
        {action}
      </Row>
      {children}
    </View>
  );
}

// ==== Controls ====

export function tap() {
  if (Platform.OS === 'ios') void Haptics.selectionAsync();
}

/** A small button and a `Choice` pill are drawn shorter than a comfortable tap; both are wide enough. */
const SMALL_REACH = reach(44, 34);
const PILL_REACH = reach(44, 36);

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  busy,
  disabled,
  small,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: IconName;
  busy?: boolean;
  disabled?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const c = useColors();
  // Disabled is drawn as a quiet fill with faint text rather than the button faded out: a faded
  // primary button reads as a gray slab, which looks broken rather than waiting for input.
  const solid = kind === 'primary' || kind === 'secondary';
  const bg = disabled ? (solid ? c.fill : 'transparent') : kind === 'primary' ? c.primary : kind === 'secondary' ? c.fill : 'transparent';
  const fg = disabled ? c.inkFaint : kind === 'primary' ? c.onPrimary : kind === 'danger' ? c.danger : kind === 'ghost' ? c.accent : c.ink;
  const off = disabled || busy;
  return (
    <Touch
      hitSlop={small ? SMALL_REACH : undefined}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      aria-busy={!!busy}
      disabled={off}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => [
        {
          backgroundColor: bg,
          borderRadius: radius.pill,
          paddingVertical: small ? 8 : 14,
          paddingHorizontal: small ? 14 : 22,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: space.sm,
          opacity: !disabled && pressed ? 0.8 : 1,
          borderWidth: kind === 'danger' ? StyleSheet.hairlineWidth : 0,
          borderColor: disabled ? c.border : c.danger,
        },
        style,
      ]}
    >
      {busy ? <ActivityIndicator size="small" color={fg} /> : icon ? <Icon name={icon} size={small ? 16 : 18} color={fg} /> : null}
      <Text style={{ color: fg, fontFamily: font.heading, fontSize: small ? size.small : size.body }}>{label}</Text>
    </Touch>
  );
}

/** A round icon-only button, for a header or a row's end. It takes taps from a little around it; give `hitSlop` where another button is that close. */
export function IconButton({ icon, onPress, label, color, size: s = 22, filled, hitSlop = reach(s + 12) }: { icon: IconName; onPress: () => void; label: string; color?: string; size?: number; filled?: boolean; hitSlop?: Insets }) {
  const c = useColors();
  return (
    <Touch
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={hitSlop}
      onPress={() => {
        tap();
        onPress();
      }}
      style={({ pressed }) => ({ padding: 6, borderRadius: radius.pill, opacity: pressed ? 0.6 : 1 })}
    >
      <Icon name={icon} size={s} color={color ?? c.ink} fill={filled ? color ?? c.ink : undefined} />
    </Touch>
  );
}

/**
 * A labelled text input. `optional` adds "(optional)" to the label; the placeholder holds only an
 * example ("e.g. ..."). A long one with a `maxLength` counts characters once it's nearly full.
 */
export function Field({ label, optional, error, style, ...props }: TextInputProps & { label?: string; optional?: boolean; error?: string | null }) {
  const c = useColors();
  const [focused, setFocused] = React.useState(false);
  const name = label && optional ? `${label} (optional)` : label;
  const ring = error ? c.danger : c.accent;
  const used = props.multiline && props.maxLength ? (props.value?.length ?? 0) : 0;
  const counter = props.maxLength && used >= props.maxLength - Math.min(100, props.maxLength / 5) ? `${used}/${props.maxLength}` : undefined;
  return (
    <View style={{ gap: space.sm }}>
      {name ? <T v="label">{name}</T> : null}
      <TextInput
        accessibilityLabel={name}
        placeholderTextColor={c.placeholder}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
        style={[
          {
            backgroundColor: c.surface,
            borderRadius: radius.md,
            borderWidth: 1,
            borderColor: error || focused ? ring : c.border,
            // Around the border rather than a thicker one, so nothing moves when the field is picked.
            boxShadow: focused ? `0 0 0 1px ${ring}` : undefined,
            paddingHorizontal: space.lg,
            paddingVertical: props.multiline ? 12 : 13,
            fontSize: size.body,
            color: c.ink,
            minHeight: props.multiline ? 96 : undefined,
            textAlignVertical: props.multiline ? 'top' : 'center',
          },
          Platform.OS === 'web' && ({ outlineStyle: 'none' } as object),
          style,
        ]}
      />
      {error ? <T v="small" color={c.danger}>{error}</T> : counter ? <T v="small" soft style={{ textAlign: 'right' }}>{counter}</T> : null}
    </View>
  );
}

/** A row of pills where one is chosen. */
export function Choice<V extends string | number | null>({
  options,
  value,
  onChange,
}: {
  options: { value: V; label: string; color?: string }[];
  value: V;
  onChange: (v: V) => void;
}) {
  const c = useColors();
  return (
    <Row gap={space.sm} wrap>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Touch
            key={String(o.value)}
            hitSlop={PILL_REACH}
            accessibilityRole="radio"
            {...picked(on)}
            onPress={() => {
              tap();
              onChange(o.value);
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
              paddingVertical: 9,
              paddingHorizontal: 15,
              borderRadius: radius.pill,
              // `fill`, not `surface`: a Choice usually sits in a Card, which is `surface`, and the pills vanished into it.
              backgroundColor: on ? c.primary : c.fill,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: on ? c.primary : c.border,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            {o.color ? <View style={{ width: 12, height: 12, borderRadius: 4, backgroundColor: o.color }} /> : null}
            <Text style={{ color: on ? c.onPrimary : c.ink, fontFamily: font.semi, fontSize: size.small }}>{o.label}</Text>
          </Touch>
        );
      })}
    </Row>
  );
}

/** A setting that's on or off, as a whole tappable row. */
export function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="switch"
      aria-checked={value}
      onPress={() => {
        tap();
        onChange(!value);
      }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <T>{label}</T>
        {hint ? <T v="small" soft>{hint}</T> : null}
      </View>
      <View style={{ width: 50, height: 30, borderRadius: 15, backgroundColor: value ? c.accent : c.inkFaint, padding: 3, alignItems: value ? 'flex-end' : 'flex-start' }}>
        {/* Off is a mid gray track with a white knob in both themes: a track near the card's color reads as disabled, not off. */}
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: value ? c.onAccent : c.onLightbox }} />
      </View>
    </Pressable>
  );
}

/** A word or two that marks a row ("Admin", "Next up"). It isn't tapped. */
export function Badge({ label }: { label: string }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: c.fill, borderRadius: radius.pill, paddingVertical: 2, paddingHorizontal: space.sm }}>
      <T v="label" color={c.accent} style={{ letterSpacing: 0.8 }}>
        {label}
      </T>
    </View>
  );
}

// ==== People and states ====

/** A person's circle: their chosen color and emoji, else a color from their name and their initial. `look` is left out only where the screen has just a name (an invite's preview). */
export function Avatar({ name, look, size: s = 32 }: { name: string; look?: AvatarLook; size?: number }) {
  const c = useColors();
  return (
    <View style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: personColor(name, look, c), alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontFamily: look?.emoji ? undefined : font.display, fontSize: s * (look?.emoji ? 0.5 : 0.45), color: c.highlightInk }}>{look?.emoji ?? name.slice(0, 1).toUpperCase()}</Text>
    </View>
  );
}

export function ErrorNote({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const c = useColors();
  return (
    <View style={{ gap: space.md, padding: space.lg, borderRadius: radius.md, backgroundColor: c.fill }}>
      <T color={c.danger}>{message}</T>
      {onRetry ? <Button label="Try again" kind="secondary" small onPress={onRetry} style={{ alignSelf: 'flex-start' }} /> : null}
    </View>
  );
}

export function Loading() {
  const c = useColors();
  return (
    <View style={{ paddingVertical: space.xxl, alignItems: 'center' }}>
      <ActivityIndicator color={c.inkSoft} />
    </View>
  );
}

export function Divider() {
  const c = useColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.border }} />;
}

/** A tappable list row: an optional leading piece, a title and subtitle, and a chevron. */
export function ListRow({ leading, title, subtitle, onPress, trailing }: { leading?: React.ReactNode; title: string; subtitle?: string; onPress?: () => void; trailing?: React.ReactNode }) {
  const c = useColors();
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, opacity: pressed ? 0.7 : 1 })}
    >
      {leading}
      <View style={{ flex: 1, gap: 2 }}>
        <T numberOfLines={1}>{title}</T>
        {subtitle ? <T v="small" soft numberOfLines={2}>{subtitle}</T> : null}
      </View>
      {trailing ?? (onPress ? <Icon name="chevronRight" size={18} color={c.inkFaint} /> : null)}
    </Pressable>
  );
}
