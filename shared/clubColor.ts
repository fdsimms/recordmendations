/** The color a club is shown with: a small tile beside its name. Imported by the app and the server. */

/** Fixed, so nothing clashes with the theme. Each carries dark ink well in both themes, so the theme's highlight ink is the text color on them. */
export const CLUB_COLORS = ['#34C79D', '#D978EA', '#FFC45C', '#8FB8FF', '#FF9E7A', '#B79CFF'];

/** The chosen color, or one picked from the club's id (steady for the same club) until an admin chooses. */
export function clubColor(id: string, chosen: string | null): string {
  if (chosen && CLUB_COLORS.includes(chosen)) return chosen;
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return CLUB_COLORS[h % CLUB_COLORS.length];
}
