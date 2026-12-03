/**
 * Browser notifications (Web Push): today's album arriving, and reviews and comments on albums you
 * sent or got. The browser's subscription goes to the server (POST /push-tokens) as `web:` plus its
 * JSON, and the server sends through the browser's push service. `public/sw.js` shows them.
 * Needs the server to have a VAPID key (GET /push/web-key); without one the app just never asks.
 * iPhones only allow it for an app added to the Home Screen, so there the page says how.
 */
import { router } from 'expo-router';
import { useEffect } from 'react';
import { get, post } from './api';

const inBrowser = typeof window !== 'undefined' && typeof navigator !== 'undefined';
export const pushSupported = inBrowser && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

const onIPhone = inBrowser && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const installed = inBrowser && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true);

/** The words that differ from the phone app's (src/lib/push.ts). */
export const pushCopy: { denied: string; installHint: string | null; emailHint: string | undefined } = {
  denied: "Notifications are blocked for Recordmendations in this browser. Allow them in the browser's settings for this site, then reload.",
  // An iPhone browser tab has no push at all; the same page added to the Home Screen does.
  installHint: onIPhone && !pushSupported && !installed ? 'To get notifications on your iPhone, tap Share, then Add to Home Screen, and open Recordmendations from there.' : null,
  emailHint: pushSupported ? undefined : "This browser can't send notifications, so this is how you'll know.",
};

/** Whether notifications are allowed, without asking. */
export async function pushPermission(): Promise<'granted' | 'denied' | 'undetermined'> {
  if (!pushSupported) return 'denied';
  return Notification.permission === 'default' ? 'undetermined' : Notification.permission;
}

let registered: string | null = null;
export const currentPushToken = () => registered;

const toBytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toKey = (buf: ArrayBuffer | null) => (buf ? btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : null);

/** Subscribes this browser, asking first when `ask` is true (which has to come from a tap). Returns whether it worked. */
export async function registerForPush(ask: boolean): Promise<boolean> {
  try {
    if (!pushSupported) return false;
    // Asked first, before any other await: browsers only show the prompt for a tap.
    let status: NotificationPermission = Notification.permission;
    if (status === 'default' && ask) status = await Notification.requestPermission();
    if (status !== 'granted') return false;
    const { key } = await get<{ key: string | null }>('/push/web-key');
    if (!key) return false;
    const reg = await navigator.serviceWorker.register('/sw.js');
    await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    // A subscription made with another key (the server's was replaced) can't be used again.
    if (sub && toKey(sub.options.applicationServerKey) !== key) {
      await sub.unsubscribe();
      sub = null;
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
    const json = sub.toJSON();
    const token = `web:${JSON.stringify({ endpoint: json.endpoint, keys: { p256dh: json.keys?.p256dh, auth: json.keys?.auth } })}`;
    await post('/push-tokens', { token });
    registered = token;
    return true;
  } catch (e) {
    console.warn('push registration failed', e);
    return false;
  }
}

/** Tapping a notification while the app is open goes to what it's about (`public/sw.js` sends the path). */
export function useNotificationTaps(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !pushSupported) return;
    const onMessage = (e: MessageEvent) => {
      const path = e.data?.type === 'open' ? e.data.path : null;
      if (typeof path === 'string' && path.startsWith('/')) router.push(path as never);
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [enabled]);
}
