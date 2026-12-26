import { Capacitor } from '@capacitor/core';
import OneSignal from '@onesignal/capacitor-plugin';

export const ONESIGNAL_APP_ID = (
  (import.meta.env.VITE_ONESIGNAL_APP_ID as string | undefined) ||
  (import.meta.env.ONESIGNAL_APP_ID as string | undefined) ||
  ''
).trim();

let initialized = false;

export interface OneSignalStatus {
  isNative: boolean;
  configured: boolean;
  initialized: boolean;
  permissionGranted: boolean;
  subscriptionId: string | null;
}

/**
 * Ініціалізує OneSignal SDK один раз під час запуску нативної Android/iOS збірки.
 */
export async function initOneSignalNative(): Promise<boolean> {
  if (!Capacitor.isNativePlatform() || !ONESIGNAL_APP_ID) {
    return false;
  }
  if (initialized) {
    return true;
  }
  try {
    await OneSignal.initialize(ONESIGNAL_APP_ID);
    initialized = true;
    return true;
  } catch {
    return false;
  }
}

/**
 * Привʼязує ідентифікатор авторизованого користувача Supabase Auth до підписки OneSignal.
 */
export async function loginOneSignalUser(userId: string): Promise<void> {
  if (!Capacitor.isNativePlatform() || !ONESIGNAL_APP_ID) return;
  const ok = await initOneSignalNative();
  if (!ok) return;
  try {
    await OneSignal.login(userId);
    const hasPerm = await OneSignal.Notifications.hasPermission().catch(() => false);
    if (hasPerm) {
      await OneSignal.User.pushSubscription.optIn();
    } else {
      const granted = await OneSignal.Notifications.requestPermission(false).catch(() => false);
      if (granted) {
        await OneSignal.User.pushSubscription.optIn();
      }
    }
  } catch {
    // Non-fatal on emulator or offline start
  }
}

export async function logoutOneSignalUser(): Promise<void> {
  if (!Capacitor.isNativePlatform() || !initialized) return;
  try {
    await OneSignal.logout();
  } catch {
    // Ignore
  }
}

/**
 * Запитує системний дозвіл на push-сповіщення (викликається після пояснення користувачу).
 */
export async function requestOneSignalPermission(): Promise<{
  granted: boolean;
  subscriptionId: string | null;
  error?: string;
}> {
  if (!Capacitor.isNativePlatform()) {
    return {
      granted: false,
      subscriptionId: null,
      error: 'OneSignal Push працює у нативній збірці на фізичному смартфоні.',
    };
  }
  if (!ONESIGNAL_APP_ID) {
    return {
      granted: false,
      subscriptionId: null,
      error: 'Вкажіть VITE_ONESIGNAL_APP_ID у локальному .env перед збіркою APK.',
    };
  }
  const ok = await initOneSignalNative();
  if (!ok) {
    return { granted: false, subscriptionId: null, error: 'Не вдалося ініціалізувати OneSignal SDK.' };
  }
  try {
    const granted = await OneSignal.Notifications.requestPermission(true);
    if (granted) {
      await OneSignal.User.pushSubscription.optIn().catch(() => undefined);
    }
    const subscriptionId = (await OneSignal.User.pushSubscription.getIdAsync().catch(() => null)) || null;
    return {
      granted: Boolean(granted),
      subscriptionId,
      error: granted ? undefined : 'Дозвіл на сповіщення відхилено в системі.',
    };
  } catch {
    return { granted: false, subscriptionId: null, error: 'Помилка запиту дозволу OneSignal.' };
  }
}

export async function getOneSignalStatus(): Promise<OneSignalStatus> {
  const isNative = Capacitor.isNativePlatform();
  const configured = Boolean(ONESIGNAL_APP_ID);
  if (!isNative || !configured || !initialized) {
    return {
      isNative,
      configured,
      initialized,
      permissionGranted: false,
      subscriptionId: null,
    };
  }
  try {
    const permissionGranted = await OneSignal.User.pushSubscription.getOptedInAsync();
    const subscriptionId = (await OneSignal.User.pushSubscription.getIdAsync().catch(() => null)) || null;
    return {
      isNative,
      configured,
      initialized,
      permissionGranted: Boolean(permissionGranted),
      subscriptionId,
    };
  } catch {
    return {
      isNative,
      configured,
      initialized,
      permissionGranted: false,
      subscriptionId: null,
    };
  }
}
