import { Capacitor, registerPlugin } from '@capacitor/core';

import type { AlarmItem } from '../data/mockAlarmData';

interface NativeAlarmPluginContract {
  scheduleAlarms(options: {
    alarms: {
      id: string;
      time: string;
      label: string;
      locationLabel: string;
      oblastNameUa: string;
      enabled: boolean;
      conditionsCsv: string;
    }[];
    vibrationEnabled: boolean;
    alertsEnabled: boolean;
  }): Promise<{ scheduledCount: number }>;
  triggerNow(options: {
    alarmId: string;
    time: string;
    label: string;
    oblast: string;
    conditions: string;
    vibrationEnabled: boolean;
  }): Promise<{ ok: boolean }>;
  stopRinging(): Promise<{ ok: boolean }>;
  checkFullScreenPermission(): Promise<{ canUseFullScreenIntent: boolean }>;
  openFullScreenSettings(): Promise<void>;
}

const NativeAlarm = registerPlugin<NativeAlarmPluginContract>('NativeAlarm');

export async function syncNativeAlarmClock(
  alarms: AlarmItem[],
  vibrationEnabled: boolean,
  alertsEnabled: boolean,
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await NativeAlarm.scheduleAlarms({
      alarms: alarms.map((a) => ({
        id: a.id,
        time: a.time,
        label: a.label || a.locationLabel || 'AlarmAlert',
        locationLabel: a.locationLabel || '',
        oblastNameUa: a.oblastNameUa || '',
        enabled: a.enabled,
        conditionsCsv: a.conditions.join(','),
      })),
      vibrationEnabled,
      alertsEnabled,
    });
  } catch {
    // Non-fatal on web or unsupported environment
  }
}

export async function triggerNativeFullScreenAlarm(params: {
  alarmId: string;
  time: string;
  label: string;
  oblast: string;
  conditions: string[];
  vibrationEnabled: boolean;
}): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await NativeAlarm.triggerNow({
      alarmId: params.alarmId,
      time: params.time,
      label: params.label,
      oblast: params.oblast,
      conditions: params.conditions.join(','),
      vibrationEnabled: params.vibrationEnabled,
    });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function stopNativeFullScreenAlarm(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await NativeAlarm.stopRinging();
  } catch {
    // Ignore
  }
}

export async function canUseNativeFullScreenAlarm(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await NativeAlarm.checkFullScreenPermission();
    return Boolean(res?.canUseFullScreenIntent);
  } catch {
    return true;
  }
}

export async function openNativeFullScreenAlarmSettings(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await NativeAlarm.openFullScreenSettings();
  } catch {
    // Ignore
  }
}
