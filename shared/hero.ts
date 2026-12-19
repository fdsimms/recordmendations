/**
 * How big the cover is when Today has a single album, so the cover, title and play button sit above
 * the tab bar without scrolling. The rest of the page is a fixed height (the header, the card's text
 * and button, the tab bar and the mini player), so the cover takes what is left of the window.
 * Pure, so the rule is tested; the screen only passes the window's height.
 */
export const HERO_MIN = 150;
export const HERO_MAX = 260;
/** Everything on the page that isn't the cover, in points, with room for the mini player bar. */
export const HERO_CHROME = 640;

export function heroCoverSize(windowHeight: number): number {
  return Math.min(HERO_MAX, Math.max(HERO_MIN, Math.round(windowHeight - HERO_CHROME)));
}
