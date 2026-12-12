import { playTestChime } from './soundService';

export type PushPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export type SmartPushKind = 'ring' | 'alert_lifted' | 'postponed_silent' | 'info_silent';

export interface SmartPushPayload {
  kind: SmartPushKind;
  title: string;
  body: string;
  tag?: string;
  url?: string;
  melodyName?: string;
  vibrationEnabled?: boolean;
}

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

export function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (
    window.location.protocol !== 'https:' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1'
  ) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => null);
  }
  return swRegistrationPromise;
}

export function getPushPermissionState(): PushPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestPushPermission(): Promise<PushPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  void registerPushServiceWorker();
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted' && typeof navigator !== 'undefined') {
      navigator.vibrate?.(45);
    }
    return result;
  } catch {
    return Notification.permission;
  }
}

export function isPushSilentByKind(kind: SmartPushKind): boolean {
  return kind === 'postponed_silent' || kind === 'info_silent';
}

export async function sendSmartPush(payload: SmartPushPayload): Promise<{ delivered: boolean; silent: boolean }> {
  const silent = isPushSilentByKind(payload.kind);

  // Звуковий та вібро-відгук лише для гучних сценаріїв (дзвінок / відбій тривоги)
  if (!silent) {
    if (payload.kind === 'alert_lifted') {
      playTestChime(payload.melodyName ?? 'Тихий схід');
    }
    if (payload.vibrationEnabled !== false && typeof navigator !== 'undefined') {
      navigator.vibrate?.(payload.kind === 'ring' ? [300, 140, 300, 140, 420] : [180, 90, 180]);
    }
  }

  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return { delivered: false, silent };
  }
  if (Notification.permission !== 'granted') {
    return { delivered: false, silent };
  }

  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: payload.body,
    icon: '/favicon.png',
    badge: '/favicon.png',
    tag: payload.tag ?? `alarmalert-${payload.kind}`,
    silent,
    requireInteraction: !silent,
    renotify: !silent,
    data: { url: payload.url ?? '/alarms', kind: payload.kind },
  };

  if (!silent && payload.vibrationEnabled !== false) {
    options.vibrate = payload.kind === 'ring' ? [300, 140, 300, 140, 420] : [180, 90, 180];
  }

  try {
    const reg = await registerPushServiceWorker();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(payload.title, options);
      return { delivered: true, silent };
    }
  } catch {
    // Fallback to window.Notification
  }

  try {
    new Notification(payload.title, {
      body: payload.body,
      icon: '/favicon.png',
      tag: options.tag,
      silent,
      requireInteraction: !silent,
    });
    return { delivered: true, silent };
  } catch {
    return { delivered: false, silent };
  }
}
