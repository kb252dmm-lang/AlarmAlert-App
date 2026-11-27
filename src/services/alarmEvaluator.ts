import type { AlarmItem } from '../data/mockAlarmData';

import { lookupOblastAlert, type AlertsSnapshot } from './alertsApi';
import type { WeatherResult } from './weatherApi';

export interface AlarmEvaluationResult {
  shouldRing: boolean;
  reasons: string[];
  isAlertActive: boolean;
  oblastName: string;
}

export interface SkippedAlarmNotice {
  alarm: AlarmItem;
  originalTime: string;
  postponedToTime: string;
  reasons: string[];
  oblastName: string;
  temperatureLabel: string;
  timestamp: string;
}

export function addMinutesToHHMM(hhmm: string, deltaMinutes: number): string {
  const [hRaw, mRaw] = hhmm.split(':').map(Number);
  const baseTotal = (Number.isFinite(hRaw) ? hRaw : 7) * 60 + (Number.isFinite(mRaw) ? mRaw : 0);
  const shifted = (baseTotal + deltaMinutes + 24 * 60) % (24 * 60);
  return `${String(Math.floor(shifted / 60)).padStart(2, '0')}:${String(shifted % 60).padStart(2, '0')}`;
}

export function resolveAlarmOblast(alarm: AlarmItem, fallbackOblast: string): string {
  if (alarm.oblastNameUa && alarm.oblastNameUa.trim()) {
    return alarm.oblastNameUa.trim();
  }
  if (alarm.locationLabel && alarm.locationLabel.includes('·')) {
    const firstPart = alarm.locationLabel.split('·')[0].trim();
    if (firstPart) return firstPart;
  }
  return fallbackOblast;
}

/**
 * Головна розумна логіка AlarmAlert:
 * Якщо на будильнику активована умова («При тривозі», «Якщо дощ» або «Мороз ≤ -5°C»)
 * і для вибраної області ця умова СПРАВДІ активна за живими API — будильник НЕ грає (автоматично скасовується).
 */
export function evaluateAlarmConditions(params: {
  alarm: AlarmItem;
  alertsSnapshot: AlertsSnapshot;
  weather: WeatherResult;
  fallbackOblast: string;
  alertsEnabled: boolean;
  weatherEnabled: boolean;
}): AlarmEvaluationResult {
  const oblastName = resolveAlarmOblast(params.alarm, params.fallbackOblast);
  const isAlertActive = lookupOblastAlert(params.alertsSnapshot.oblastAlerts, oblastName);
  const reasons: string[] = [];

  if (params.alertsEnabled && params.alarm.conditions.includes('alert') && isAlertActive) {
    reasons.push(`🚨 Повітряна тривога (${oblastName})`);
  }

  if (params.weatherEnabled && params.alarm.conditions.includes('rain') && params.weather.isRaining) {
    reasons.push(`🌧️ Йде дощ (${params.weather.temperatureLabel})`);
  }

  if (params.weatherEnabled && params.alarm.conditions.includes('frost') && params.weather.temperatureC <= -5) {
    reasons.push(`🥶 Мороз ${params.weather.temperatureLabel} (≤ -5°C)`);
  }

  return {
    shouldRing: reasons.length === 0,
    reasons,
    isAlertActive,
    oblastName,
  };
}
