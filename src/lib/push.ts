/**
 * iPhone notifications: today's album arriving, and reviews and comments on albums you sent or got.
 * The token goes to the server (POST /push-tokens), which sends through Expo's push service.
 * Needs the EAS project id in app.json (`extra.eas.projectId`, written by `eas init`); without it
 * the app runs fine and just never asks.
 */
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { post } from './api';

export const pushSupported = true;

/** The words that differ from the web app's (src/lib/push.web.ts). */
export const pushCopy: { denied: string; installHint: string | null; emailHint: string | undefined } = {
  denied: 'Notifications are off for Recordmendations. Turn them on in the Settings app, under Notifications.',
  installHint: null,
  emailHint: undefined,
};

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/** Whether notifications are allowed, without asking. */
export async function pushPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  const { status } = await Notifications.getPermissionsAsync();
  return status;
}

let registered: string | null = null;
export const currentPushToken = () => registered;

/** Registers this phone for notifications, asking first when `ask` is true. Returns whether it worked. */
export async function registerForPush(ask: boolean): Promise<boolean> {
  try {
    if (!Device.isDevice || !projectId()) return false;
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted' && ask) status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== 'granted') return false;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
    await post('/push-tokens', { token: data });
    registered = data;
    return true;
  } catch (e) {
    console.warn('push registration failed', e);
    return false;
  }
}

/** Tapping a notification opens what it's about (the server puts the path in `data.path`). */
export function useNotificationTaps(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const go = (r: Notifications.NotificationResponse | null) => {
      const path = r?.notification.request.content.data?.path;
      if (typeof path === 'string' && path.startsWith('/')) router.push(path as never);
    };
    void Notifications.getLastNotificationResponseAsync().then(go);
    const sub = Notifications.addNotificationResponseReceivedListener(go);
    return () => sub.remove();
  }, [enabled]);
}
