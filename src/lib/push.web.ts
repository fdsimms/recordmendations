/** The web app has no notifications: email ("Email me when one arrives") stands in for them. */
export const pushSupported = false;
export async function pushPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  return 'denied';
}
export const currentPushToken = () => null;
export async function registerForPush(_ask: boolean): Promise<boolean> {
  return false;
}
export function useNotificationTaps(_enabled: boolean) {}
