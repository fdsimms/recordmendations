/** What a person can pick for their avatar: a circle color and an emoji, either one optional. Imported by the app and the server. */

export interface AvatarLook {
  /** One of AVATAR_COLORS, or null for the color the app picks from their name. */
  color: string | null;
  /** One of AVATAR_EMOJI, or null to show their initial. */
  emoji: string | null;
}

/** Each carries dark ink well in both themes, so the theme's highlight ink is always the text color on them. */
export const AVATAR_COLORS = ['#34C79D', '#D978EA', '#FFC45C', '#8FB8FF', '#FF9E7A', '#F2A07B'];

export const AVATAR_EMOJI = ['🎧', '🎸', '🎹', '🥁', '🎷', '🎺', '🎻', '🪕', '🎤', '📻', '💿', '🎵', '🌵', '🌊', '🔥', '🌙', '🐙', '🦊', '🐸', '🐢', '🦉', '🐝', '🍄'];

export const NO_AVATAR: AvatarLook = { color: null, emoji: null };
