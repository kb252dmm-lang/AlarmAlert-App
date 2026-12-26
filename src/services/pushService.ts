import { Capacitor } from '@capacitor/core';
import { Haptics, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';

import type { AlarmItem } from '../data/mockAlarmData';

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

const LOUD_CHANNEL_ID = 'alarmalert_loud_v2';
const SILENT_CHANNEL_ID = 'alarmalert_silent_v2';

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;
let nativeChannelsReady = false;
let nativeNotifSeq = 2000;

function alarmIdToNotifId(alarmId: string): number {
  let hash = 0;
  for (let i = 0; i < alarmId.length; i += 1) {
    hash = (hash * 31 + alarmId.charCodeAt(i)) % 8000;
  }
  return 10000 + Math.abs(hash);
}

/**
 * Створює два реальні Android Notification Channels:
 * 1) alarmalert_loud_v2 (importance 5 — спливаюча верхня шторка + системний звук + вібрація)
 * 2) alarmalert_silent_v2 (importance 3 — тихе сповіщення у шторці без звуку/вібрації для +5 хв)
 */
export async function ensureNativeNotificationChannels(): Promise<void> {
  if (!Capacitor.isNativePlatform() || nativeChannelsReady) return;
  try {
    await LocalNotifications.createChannel({
      id: LOUD_CHANNEL_ID,
      name: 'Будильник і відбій тривоги',
      description: 'Гучні системні сповіщення зі звуком та вібрацією',
      importance: 5,
      visibility: 1,
      vibration: true,
      lights: true,
      sound: 'default',
    });
    await LocalNotifications.createChannel({
      id: SILENT_CHANNEL_ID,
      name: 'Тихе перенесення (+5 хв)',
      description: 'Беззвучні сповіщення про перенесення будильника при тривозі, дощі чи морозі',
      importance: 3,
      visibility: 1,
      vibration: false,
      lights: false,
    });
    nativeChannelsReady = true;
  } catch {
    // Non-fatal on platforms without channels (iOS/web)
  }
}

export function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (Capacitor.isNativePlatform()) {
    void ensureNativeNotificationChannels();
    return Promise.resolve(null);
  }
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
  if (Capacitor.isNativePlatform()) {
    return 'default';
  }
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestPushPermission(): Promise<PushPermissionState> {
  if (Capacitor.isNativePlatform()) {
    await ensureNativeNotificationChannels();
    try {
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') {
        return 'granted';
      }
      const requested = await LocalNotifications.requestPermissions();
      if (requested.display === 'granted') {
        void Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
        return 'granted';
      }
      return 'denied';
    } catch {
      return 'default';
    }
  }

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
    if (payload.vibrationEnabled !== false) {
      if (Capacitor.isNativePlatform()) {
        void Haptics.vibrate({ duration: payload.kind === 'ring' ? 500 : 250 }).catch(() => undefined);
      } else if (typeof navigator !== 'undefined') {
        navigator.vibrate?.(payload.kind === 'ring' ? [300, 140, 300, 140, 420] : [180, 90, 180]);
      }
    }
  }

  // Нативний Android / iOS: реальне верхнє системне сповіщення (heads-up banner / шторка)
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNativeNotificationChannels();
      const perm = await LocalNotifications.checkPermissions();
      let display = perm.display;
      if (display !== 'granted') {
        const req = await LocalNotifications.requestPermissions();
        display = req.display;
      }
      if (display !== 'granted') {
        return { delivered: false, silent };
      }
      nativeNotifSeq = (nativeNotifSeq % 7000) + 2001;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: nativeNotifSeq,
            title: payload.title,
            body: payload.body,
            channelId: silent ? SILENT_CHANNEL_ID : LOUD_CHANNEL_ID,
            schedule: {
              at: new Date(Date.now() + 200),
              allowWhileIdle: true,
            },
            autoCancel: true,
            ongoing: false,
            extra: {
              kind: payload.kind,
              url: payload.url ?? '/alarms',
            },
          },
        ],
      });
      return { delivered: true, silent };
    } catch {
      return { delivered: false, silent };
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
    data: { url: payload.url ?? '/alarms', kind: payload.kind },
  };

  if (!silent && payload.vibrationEnabled !== false) {
    options.vibrate = payload.kind === 'ring' ? [300, 140, 300, 140, 420] : [180, 90, 180];
    options.renotify = true;
  }

  try {
    const reg = await registerPushServiceWorker();
    if (reg && typeof reg.showNotification === 'function') {
      await reg.showNotification(payload.title, options);
      return { delivered: true, silent };
    }
  } catch {
    // Fallback to Notification constructor below
  }

  try {
    new Notification(payload.title, options);
    return { delivered: true, silent };
  } catch {
    return { delivered: false, silent };
  }
}

function computeNextTriggerDate(hhmm: string): Date | null {
  const parts = hhmm.split(':').map(Number);
  if (parts.length !== 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
    return null;
  }
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth(), now.getDate(), parts[0], parts[1], 0, 0);
  if (target.getTime() <= now.getTime() + 5000) {
    target.setDate(target.getDate() + 1);
  }
  return target;
}

/**
 * Синхронізує активні будильники з нативним Android AlarmManager / LocalNotifications,
 * щоб сповіщення зі звуком приходили навіть при згорнутому додатку або вимкненому екрані.
 */
export async function syncNativeAlarmSchedules(alarms: AlarmItem[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await ensureNativeNotificationChannels();
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;

    const pending = await LocalNotifications.getPending();
    const existingAlarmIds = pending.notifications.filter((n) => n.id >= 10000 && n.id < 20000);
    if (existingAlarmIds.length > 0) {
      await LocalNotifications.cancel({
        notifications: existingAlarmIds.map((n) => ({ id: n.id })),
      });
    }

    const toSchedule = alarms
      .filter((a) => a.enabled)
      .map((alarm) => {
        const at = computeNextTriggerDate(alarm.time);
        if (!at) return null;
        return {
          id: alarmIdToNotifId(alarm.id),
          title: `Будильник ${alarm.time} — AlarmAlert`,
          body: `${alarm.label || alarm.locationLabel || 'Час прокидатися'} (${alarm.days})`,
          channelId: LOUD_CHANNEL_ID,
          schedule: {
            at,
            allowWhileIdle: true,
          },
          autoCancel: true,
          extra: { alarmId: alarm.id, url: '/alarms' },
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (toSchedule.length > 0) {
      await LocalNotifications.schedule({ notifications: toSchedule });
    }
  } catch {
    // Non-fatal
  }
}

export async function cancelNativeScheduledAlarm(alarmId: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: alarmIdToNotifId(alarmId) }],
    });
  } catch {
    // Ignore
  }
}
