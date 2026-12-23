import { supabase } from '../integrations/supabase/client';

export interface PushStatusResult {
  supported: boolean;
  permission: NotificationPermission | 'unsupported';
  hasVapidKey: boolean;
}

export interface EnablePushResult {
  ok: boolean;
  permission: NotificationPermission | 'unsupported';
  tokenRegistered: boolean;
  message: string;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replaceAll('-', '+').replaceAll('_', '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary);
}

export async function getPushEnvironmentStatus(): Promise<PushStatusResult> {
  const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env || {};
  const hasVapidKey = Boolean((viteEnv.VITE_WEB_PUSH_VAPID_PUBLIC_KEY || '').trim());
  if (
    typeof window === 'undefined' ||
    !('Notification' in window) ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window)
  ) {
    return { supported: false, permission: 'unsupported', hasVapidKey };
  }
  return {
    supported: true,
    permission: Notification.permission,
    hasVapidKey,
  };
}

/**
 * Registers the standard Web Push service worker (/sw-notifications.js) and stores the
 * push subscription in Supabase `push_subscriptions` when VITE_WEB_PUSH_VAPID_PUBLIC_KEY is set.
 */
export async function enableBrowserPushForUser(uid: string): Promise<EnablePushResult> {
  const env = await getPushEnvironmentStatus();
  if (!env.supported) {
    return {
      ok: false,
      permission: 'unsupported',
      tokenRegistered: false,
      message: 'Web Push is not supported in this browser or embedded frame.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission === 'denied') {
    return {
      ok: false,
      permission: 'denied',
      tokenRegistered: false,
      message: 'Notifications are blocked in your browser settings.',
    };
  }
  if (permission !== 'granted') {
    return {
      ok: false,
      permission,
      tokenRegistered: false,
      message: 'Notification permission prompt was dismissed.',
    };
  }

  const viteEnv = (import.meta as { env?: Record<string, string | undefined> }).env || {};
  const vapidPublicKey = (viteEnv.VITE_WEB_PUSH_VAPID_PUBLIC_KEY || '').trim();
  if (!vapidPublicKey) {
    return {
      ok: true,
      permission: 'granted',
      tokenRegistered: false,
      message:
        'Browser permission saved. Set VITE_WEB_PUSH_VAPID_PUBLIC_KEY in your environment to complete Web Push registration.',
    };
  }

  try {
    const registration = await navigator.serviceWorker.register('/sw-notifications.js', {
      scope: '/',
    });
    const existingSub = await registration.pushManager.getSubscription();
    const keyBytes = urlBase64ToUint8Array(vapidPublicKey);
    const subscription =
      existingSub ||
      (await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes.buffer as ArrayBuffer,
      }));

    if (supabase) {
      const p256dh = arrayBufferToBase64(subscription.getKey('p256dh'));
      const auth = arrayBufferToBase64(subscription.getKey('auth'));
      const { error: subErr } = await supabase.from('push_subscriptions').upsert(
        {
          user_id: uid,
          endpoint: subscription.endpoint,
          p256dh,
          auth,
          user_agent: (navigator.userAgent || 'browser').slice(0, 255),
        },
        { onConflict: 'endpoint' }
      );
      if (subErr) {
        return {
          ok: false,
          permission: 'granted',
          tokenRegistered: false,
          message: `Push subscription could not be saved: ${subErr.message}`,
        };
      }
    }

    return {
      ok: true,
      permission: 'granted',
      tokenRegistered: true,
      message: 'Web Push notifications are registered for this device.',
    };
  } catch (err) {
    return {
      ok: false,
      permission,
      tokenRegistered: false,
      message:
        err instanceof Error
          ? err.message
          : 'Unable to register Web Push subscription.',
    };
  }
}

export async function disableBrowserPushForUser(uid: string): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration('/sw-notifications.js');
  const subscription = await registration?.pushManager?.getSubscription();
  if (!subscription) return;

  if (supabase) {
    const { error } = await supabase
      .from('push_subscriptions')
      .delete()
      .eq('user_id', uid)
      .eq('endpoint', subscription.endpoint);
    if (error) throw new Error(`Push subscription could not be removed: ${error.message}`);
  }

  const unsubscribed = await subscription.unsubscribe();
  if (!unsubscribed) {
    throw new Error('The browser did not remove the push subscription.');
  }
}

/**
 * Listens for foreground messages forwarded by /sw-notifications.js.
 */
export async function subscribeForegroundPushMessages(
  onNotify: (payload: { title: string; body: string }) => void
): Promise<() => void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return () => {};
  }

  const handler = (event: MessageEvent) => {
    const data = event.data as { type?: string; title?: string; body?: string } | null;
    if (data && data.type === 'BILLBOX_PUSH_NOTIFICATION') {
      onNotify({
        title: data.title || 'Bill Box Reminder',
        body: data.body || '',
      });
    }
  };

  navigator.serviceWorker.addEventListener('message', handler);
  return () => {
    navigator.serviceWorker.removeEventListener('message', handler);
  };
}
