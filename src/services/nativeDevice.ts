import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Share } from '@capacitor/share';

export interface NativePositionResult {
  ok: boolean;
  lat?: number;
  lon?: number;
  accuracyMeters?: number;
  source?: 'capacitor-geolocation' | 'browser-geolocation';
  cancelled?: boolean;
  error?: string;
}

export interface NativeShareResult {
  ok: boolean;
  cancelled?: boolean;
  source?: 'capacitor-share' | 'web-share' | 'clipboard';
  error?: string;
}

/**
 * Визначає поточні GPS-координати через нативний плагін @capacitor/geolocation
 * (або Web Geolocation API у браузері) з коректною обробкою відмови в дозволі.
 */
export async function getDevicePosition(): Promise<NativePositionResult> {
  if (Capacitor.isNativePlatform()) {
    try {
      const currentPerms = await Geolocation.checkPermissions();
      if (currentPerms.location !== 'granted' && currentPerms.coarseLocation !== 'granted') {
        const requested = await Geolocation.requestPermissions({ permissions: ['location'] });
        if (requested.location !== 'granted' && requested.coarseLocation !== 'granted') {
          return {
            ok: false,
            cancelled: true,
            error: 'Доступ до геолокації відхилено. Увімкніть дозвіл GPS у налаштуваннях телефону.',
          };
        }
      }
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 15000,
      });
      return {
        ok: true,
        lat: pos.coords.latitude,
        lon: pos.coords.longitude,
        accuracyMeters: Math.round(pos.coords.accuracy),
        source: 'capacitor-geolocation',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const denied = /denied|permission|cancel/i.test(msg);
      return {
        ok: false,
        cancelled: denied,
        error: denied
          ? 'Геолокацію скасовано або заборонено в дозволах системи.'
          : 'Не вдалося отримати GPS-координати. Перевірте, чи увімкнено геолокацію на телефоні.',
      };
    }
  }

  // Веб-резерв для тестування в браузері
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { ok: false, error: 'Геолокація недоступна на цьому пристрої.' };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyMeters: Math.round(pos.coords.accuracy),
          source: 'browser-geolocation',
        }),
      (err) => {
        const denied = err.code === 1;
        resolve({
          ok: false,
          cancelled: denied,
          error: denied
            ? 'Доступ до геолокації відхилено у браузері.'
            : 'Не вдалося визначити координати. Спробуйте ще раз або оберіть точку на карті.',
        });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 },
    );
  });
}

/**
 * Відкриває системне меню поширення Android/iOS через @capacitor/share
 * з реальними даними будильника з Supabase та обробкою скасування.
 */
export async function shareAlarmText(params: {
  title: string;
  text: string;
  dialogTitle?: string;
}): Promise<NativeShareResult> {
  if (Capacitor.isNativePlatform()) {
    try {
      const can = await Share.canShare();
      if (!can.value) {
        return { ok: false, error: 'Системне меню поширення недоступне на цьому пристрої.' };
      }
      await Share.share({
        title: params.title,
        text: params.text,
        dialogTitle: params.dialogTitle ?? 'Поділитися будильником AlarmAlert',
      });
      return { ok: true, source: 'capacitor-share' };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel|dismiss|abort/i.test(msg)) {
        return { ok: false, cancelled: true, error: 'Поширення скасовано користувачем.' };
      }
      return { ok: false, error: 'Не вдалося відкрити меню поширення.' };
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: params.title, text: params.text });
      return { ok: true, source: 'web-share' };
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return { ok: false, cancelled: true, error: 'Поширення скасовано користувачем.' };
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(`${params.title}\n${params.text}`);
      return { ok: true, source: 'clipboard' };
    } catch {
      return { ok: false, error: 'Не вдалося скопіювати текст для поширення.' };
    }
  }

  return { ok: false, error: 'Функція поширення недоступна в цьому середовищі.' };
}
