/** Where a recording was left, kept on this device: an episode in the app's own player (player.tsx), and a video on the TV (src/ui/tv). `resumeAt` (shared/embed.ts) decides whether to pick up there. */
import { resumeAt } from '../../shared/embed';
import { storage } from './storage';

const key = (recId: string) => `rec.pos.${recId}`;
/** How often it's written down, in seconds of playback. */
export const SAVE_EVERY = 5;

/** The second it was left at, or 0. Its length isn't known before it loads, so only the very start is ruled out. */
export async function savedPosition(recId: string): Promise<number> {
  return resumeAt(Number((await storage.get(key(recId)).catch(() => null)) ?? 0), 0);
}
export const savePosition = (recId: string, seconds: number) => void storage.set(key(recId), String(seconds)).catch(() => undefined);
/** It played to the end, so next time it starts at the beginning. */
export const forgetPosition = (recId: string) => void storage.remove(key(recId)).catch(() => undefined);
