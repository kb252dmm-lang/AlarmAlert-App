import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  MOCK_INITIAL_ALARMS,
  MOCK_INITIAL_LESSONS,
  MOCK_INITIAL_MESSAGES,
  MOCK_INITIAL_SETTINGS,
  MOCK_REGIONS,
  WEEK_DAYS,
  type AlarmItem,
  type AppSettingsState,
  type ChatMessage,
  type ConditionKey,
  type DayCode,
  type GridDensity,
  type LessonItem,
  type RegionOption,
  type SmartAlarmChip,
} from '../data/mockAlarmData';
import { UKRAINE_OBLASTS } from '../data/ukraineOblasts';
import { askAiAssistant } from '../services/aiBotApi';
import { addMinutesToHHMM, evaluateAlarmConditions, type SkippedAlarmNotice } from '../services/alarmEvaluator';
import { fetchLiveUkraineAlerts, lookupOblastAlert, type AlertsSnapshot } from '../services/alertsApi';
import { DEFAULT_SELECTED_LOCATION, formatLocationSubtitle, type SelectedLocation } from '../services/geocodingApi';
import {
  getPushPermissionState,
  registerPushServiceWorker,
  requestPushPermission,
  sendSmartPush,
  type PushPermissionState,
} from '../services/pushService';
import { fetchCommuteRoute, type RouteSummary, type TransportProfile } from '../services/routeApi';
import { playTestChime, startAlarmLoop, stopAlarmLoop, unlockAudioContext } from '../services/soundService';
import {
  fetchCloudPushEvents,
  hashAccessKey,
  logCloudPushEvent,
  normalizeAccessKey,
  saveVaultState,
  verifyAndConnectVault,
  type CloudPushEvent,
  type CloudVaultSnapshot,
} from '../services/supabaseSync';
import { fetchLiveWeather, formatLocationDateTime, type WeatherResult } from '../services/weatherApi';

import { AlarmStoreContext, type CloudSyncStatus } from './useAlarmStore';

export const STORAGE_KEY = 'alarmalert_state_v4';
export const LOCATION_SYNC_CHANNEL = 'alarmalert_location_sync_v4';
export const ACCESS_KEY_STORAGE = 'alarmalert_access_key_v1';

interface PersistedState {
  alarms?: AlarmItem[];
  activeDays?: DayCode[];
  activeConditions?: ConditionKey[];
  messages?: ChatMessage[];
  lessons?: LessonItem[];
  settings?: Partial<AppSettingsState>;
}

function loadPersistedState(): PersistedState {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as PersistedState;
  } catch {
    return {};
  }
}

const JS_DAY_TO_UA = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

function doesAlarmMatchToday(days: string, jsDay: number): boolean {
  const clean = days.trim();
  if (!clean || clean.includes('Щодня') || clean.includes('Сьогодні') || clean.includes('Відкладено')) {
    return true;
  }
  if (clean.includes('Пн–Пт') || clean.includes('Пн-Пт')) {
    return jsDay >= 1 && jsDay <= 5;
  }
  if (clean.includes('Сб–Нд') || clean.includes('Сб-Нд')) {
    return jsDay === 0 || jsDay === 6;
  }
  const todayCode = JS_DAY_TO_UA[jsDay];
  return clean.includes(todayCode);
}

function formatNowHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function buildInitialAlertsSnapshot(): AlertsSnapshot {
  const map: Record<string, boolean> = {};
  for (const o of UKRAINE_OBLASTS) {
    map[o.nameUa] = o.isAlertDefault;
  }
  return {
    oblastAlerts: map,
    source: 'Cached Fallback',
    updatedAt: '06:23:00',
  };
}

export const AlarmStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = useMemo(() => loadPersistedState(), []);

  const [alarms, setAlarms] = useState<AlarmItem[]>(initial.alarms ?? MOCK_INITIAL_ALARMS);
  const [activeDays, setActiveDays] = useState<DayCode[]>(initial.activeDays ?? ['Пн', 'Вт', 'Ср', 'Пт']);
  const [activeConditions, setActiveConditions] = useState<ConditionKey[]>(
    initial.activeConditions ?? ['alert', 'rain'],
  );
  const [messages, setMessages] = useState<ChatMessage[]>(initial.messages ?? MOCK_INITIAL_MESSAGES);
  const [lessons, setLessons] = useState<LessonItem[]>(initial.lessons ?? MOCK_INITIAL_LESSONS);
  const [settings, setSettings] = useState<AppSettingsState>(() => {
    const merged = {
      ...MOCK_INITIAL_SETTINGS,
      ...(initial.settings ?? {}),
    };
    if (!merged.selectedLocation || !merged.selectedLocation.oblastShort) {
      merged.selectedLocation = DEFAULT_SELECTED_LOCATION;
    }
    return merged;
  });

  const selectedLocation = settings.selectedLocation ?? DEFAULT_SELECTED_LOCATION;

  const currentRegion: RegionOption = useMemo(() => {
    const base = MOCK_REGIONS[settings.regionIndex] ?? MOCK_REGIONS[0];
    const sub = formatLocationSubtitle(selectedLocation);
    return {
      ...base,
      name: sub,
      nameEn: sub,
      oblastNameUa: selectedLocation.oblast,
      shortSubtitle: sub,
      lat: selectedLocation.lat,
      lon: selectedLocation.lon,
      startLonLat: [selectedLocation.lon, selectedLocation.lat],
    };
  }, [selectedLocation, settings.regionIndex]);

  const [weather, setWeather] = useState<WeatherResult>({
    temperatureC: 1,
    temperatureLabel: currentRegion.temperature,
    isRaining: false,
    isFreezing: false,
    timezone: 'Europe/Kyiv',
    source: 'Fallback',
    updatedAt: '06:23',
  });
  const [alertsSnapshot, setAlertsSnapshot] = useState<AlertsSnapshot>(buildInitialAlertsSnapshot);
  const [routeSummary, setRouteSummary] = useState<RouteSummary>({
    distanceKm: 3.4,
    durationMin: 24,
    profile: settings.transportProfile,
    source: 'Offline Estimate',
    geometryCoords: [currentRegion.startLonLat, [28.6368, 50.2442]],
  });
  const [isBotLoading, setIsBotLoading] = useState(false);
  const [isRouteLoading, setIsRouteLoading] = useState(false);
  const [ringingAlarm, setRingingAlarm] = useState<AlarmItem | null>(null);
  const [skippedNotice, setSkippedNotice] = useState<SkippedAlarmNotice | null>(null);
  const [accessKey, setAccessKey] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const saved = window.localStorage.getItem(ACCESS_KEY_STORAGE);
      return saved ? normalizeAccessKey(saved) : null;
    } catch {
      return null;
    }
  });
  const [cloudVaultId, setCloudVaultId] = useState<string | null>(null);
  const [accessKeyHash, setAccessKeyHash] = useState<string | null>(null);
  const [accessKeyExpiresAt, setAccessKeyExpiresAt] = useState<string | null>(null);
  const [cloudSyncStatus, setCloudSyncStatus] = useState<CloudSyncStatus>(() => (accessKey ? 'syncing' : 'local'));
  const isAccessKeyActive = Boolean(accessKey && cloudVaultId && accessKeyHash);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [cloudPushEvents, setCloudPushEvents] = useState<CloudPushEvent[]>([]);
  const [isAuthModalOpen, setAuthModalOpen] = useState(false);
  const [pushPermission, setPushPermission] = useState<PushPermissionState>(() => getPushPermissionState());
  const triggeredMinuteKeysRef = useRef<Set<string>>(new Set());
  const prevOblastAlertRef = useRef<boolean | null>(null);
  const isHydratingCloudRef = useRef(false);

  // Реєструємо Service Worker для системних пуш-сповіщень при старті
  useEffect(() => {
    void registerPushServiceWorker();
  }, []);

  // Розблоковуємо аудіо при першому кліку користувача, щоб будильник гарантовано заграв вчасно
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleUnlock = () => unlockAudioContext();
    window.addEventListener('pointerdown', handleUnlock, { passive: true });
    window.addEventListener('keydown', handleUnlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  // Головна перевірка живих API тривоги та погоди для конкретної області перед дзвінком
  const evaluateAndTriggerAlarm = useCallback(
    async (alarm: AlarmItem) => {
      const targetLat = alarm.lat ?? selectedLocation.lat;
      const targetLon = alarm.lon ?? selectedLocation.lon;

      const [freshAlerts, freshWeather] = await Promise.all([
        fetchLiveUkraineAlerts(),
        fetchLiveWeather(targetLat, targetLon),
      ]);

      const effectiveAlerts =
        freshAlerts.source === 'Ubilling Live API' || alertsSnapshot.source !== 'Ubilling Live API'
          ? freshAlerts
          : alertsSnapshot;
      if (freshAlerts.source === 'Ubilling Live API') {
        setAlertsSnapshot(freshAlerts);
      }

      const effectiveWeather =
        freshWeather.source === 'Open-Meteo Live' || weather.source !== 'Open-Meteo Live' ? freshWeather : weather;
      if (
        freshWeather.source === 'Open-Meteo Live' &&
        targetLat === selectedLocation.lat &&
        targetLon === selectedLocation.lon
      ) {
        setWeather(freshWeather);
      }

      const evaluation = evaluateAlarmConditions({
        alarm,
        alertsSnapshot: effectiveAlerts,
        weather: effectiveWeather,
        fallbackOblast: selectedLocation.oblast,
        alertsEnabled: settings.alertsEnabled,
        weatherEnabled: settings.weatherEnabled,
      });

      if (!evaluation.shouldRing) {
        // Умова активна (тривога в області / дощ / мороз ≤ -5°C): НЕ скасовуємо, а переносимо на +5 хвилин!
        stopAlarmLoop();
        setRingingAlarm(null);
        const postponedToTime = addMinutesToHHMM(alarm.time, 5);
        setAlarms((prev) =>
          prev.map((item) =>
            item.id === alarm.id
              ? {
                  ...item,
                  time: postponedToTime,
                  enabled: true,
                }
              : item,
          ),
        );
        setSkippedNotice({
          alarm: { ...alarm, time: postponedToTime },
          originalTime: alarm.time,
          postponedToTime,
          reasons: evaluation.reasons,
          oblastName: evaluation.oblastName,
          temperatureLabel: effectiveWeather.temperatureLabel,
          timestamp: formatNowHHMM(new Date()),
        });
        // Тихе пуш-сповіщення БЕЗ звуку (щоб не будити користувача під час тривоги/дощу/морозу)
        void sendSmartPush({
          kind: 'postponed_silent',
          title: `Будильник ${alarm.time} перенесено на ${postponedToTime} (+5 хв)`,
          body: `${evaluation.reasons.join(' · ')} — ${evaluation.oblastName} (${effectiveWeather.temperatureLabel})`,
          tag: `postpone-${alarm.id}`,
          vibrationEnabled: false,
        });
        if (accessKey && cloudVaultId) {
          void logCloudPushEvent(accessKey, cloudVaultId, {
            event_type: 'postponed_silent',
            alarm_time: alarm.time,
            postponed_to: postponedToTime,
            sound_enabled: false,
            reason: evaluation.reasons.join(' · '),
          }).then(() => fetchCloudPushEvents(accessKey, cloudVaultId).then(setCloudPushEvents));
        }
        return;
      }

      setSkippedNotice(null);
      setRingingAlarm(alarm);
      startAlarmLoop(settings.melody, settings.vibrationEnabled);
      // Гучне пуш-сповіщення ЗІ ЗВУКОМ і вібрацією при спрацюванні будильника
      void sendSmartPush({
        kind: 'ring',
        title: `Будильник ${alarm.time} — AlarmAlert`,
        body: `${alarm.locationLabel ?? currentRegion.name} · ${effectiveWeather.temperatureLabel}`,
        tag: `ring-${alarm.id}`,
        melodyName: settings.melody,
        vibrationEnabled: settings.vibrationEnabled,
      });
      if (accessKey && cloudVaultId) {
        void logCloudPushEvent(accessKey, cloudVaultId, {
          event_type: 'ring',
          alarm_time: alarm.time,
          postponed_to: null,
          sound_enabled: true,
          reason: alarm.locationLabel ?? currentRegion.name,
        }).then(() => fetchCloudPushEvents(accessKey, cloudVaultId).then(setCloudPushEvents));
      }
    },
    [
      accessKey,
      alertsSnapshot,
      cloudVaultId,
      currentRegion.name,
      selectedLocation.lat,
      selectedLocation.lon,
      selectedLocation.oblast,
      settings.alertsEnabled,
      settings.melody,
      settings.vibrationEnabled,
      settings.weatherEnabled,
      weather,
    ],
  );

  // Реальний планувальник будильників (перевірка щосекунди за системним годинником)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const checkAlarms = () => {
      if (ringingAlarm) return;
      const now = new Date();
      const nowHHMM = formatNowHHMM(now);
      const datePrefix = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}_${nowHHMM}`;

      const match = alarms.find((alarm) => {
        if (!alarm.enabled) return false;
        if (alarm.time !== nowHHMM) return false;
        if (!doesAlarmMatchToday(alarm.days, now.getDay())) return false;
        const triggerKey = `${alarm.id}_${datePrefix}`;
        return !triggeredMinuteKeysRef.current.has(triggerKey);
      });

      if (match) {
        const triggerKey = `${match.id}_${datePrefix}`;
        triggeredMinuteKeysRef.current.add(triggerKey);
        void evaluateAndTriggerAlarm(match);
      }
    };

    checkAlarms();
    const timerId = window.setInterval(checkAlarms, 1000);
    return () => window.clearInterval(timerId);
  }, [alarms, evaluateAndTriggerAlarm, ringingAlarm]);

  useEffect(() => () => stopAlarmLoop(), []);

  // Збереження стану в localStorage
  useEffect(() => {
    try {
      const payload: PersistedState = {
        alarms,
        activeDays,
        activeConditions,
        messages,
        lessons,
        settings,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
  }, [alarms, activeDays, activeConditions, messages, lessons, settings]);

  // Міжвкладкова синхронізація вибраної точки з Google Карти (/map-picker)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue) as PersistedState;
          const nextLoc = parsed.settings?.selectedLocation;
          if (nextLoc && nextLoc.oblastShort) {
            setSettings((prev) => ({
              ...prev,
              activeTileId: 'location',
              selectedLocation: nextLoc,
            }));
          }
        } catch {
          // Ignore malformed JSON
        }
      }
    };

    window.addEventListener('storage', handleStorage);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(LOCATION_SYNC_CHANNEL);
      channel.onmessage = (msg: MessageEvent<{ type?: string; location?: SelectedLocation }>) => {
        if (msg.data?.type === 'LOCATION_UPDATED' && msg.data.location) {
          const nextLoc = msg.data.location;
          setSettings((prev) => ({
            ...prev,
            activeTileId: 'location',
            selectedLocation: nextLoc,
          }));
        }
      };
    }

    return () => {
      window.removeEventListener('storage', handleStorage);
      channel?.close();
    };
  }, []);

  const refreshLiveWeather = useCallback(async () => {
    const res = await fetchLiveWeather(currentRegion.lat, currentRegion.lon);
    setWeather(res);
  }, [currentRegion.lat, currentRegion.lon]);

  const refreshLiveAlerts = useCallback(async () => {
    const snap = await fetchLiveUkraineAlerts();
    setAlertsSnapshot(snap);
  }, []);

  const refreshRoute = useCallback(
    async (profileOverride?: TransportProfile, keyOverride?: string, webhookOverride?: string) => {
      setIsRouteLoading(true);
      try {
        const res = await fetchCommuteRoute({
          startCoords: currentRegion.startLonLat,
          profile: profileOverride ?? settings.transportProfile,
          orsApiKey: keyOverride ?? settings.orsApiKey,
          orsWebhookUrl: webhookOverride ?? settings.orsWebhookUrl,
        });
        setRouteSummary(res);
      } finally {
        setIsRouteLoading(false);
      }
    },
    [currentRegion.startLonLat, settings.orsApiKey, settings.orsWebhookUrl, settings.transportProfile],
  );

  // Початкове та реактивне завантаження живих API (Open-Meteo, Alerts, Route)
  useEffect(() => {
    let active = true;
    void fetchLiveWeather(currentRegion.lat, currentRegion.lon).then((res) => {
      if (active) {
        setWeather(res);
      }
    });
    void fetchCommuteRoute({
      startCoords: currentRegion.startLonLat,
      profile: settings.transportProfile,
      orsApiKey: settings.orsApiKey,
      orsWebhookUrl: settings.orsWebhookUrl,
    }).then((res) => {
      if (active) {
        setRouteSummary(res);
      }
    });
    return () => {
      active = false;
    };
  }, [
    currentRegion.lat,
    currentRegion.lon,
    currentRegion.startLonLat,
    settings.orsApiKey,
    settings.orsWebhookUrl,
    settings.transportProfile,
  ]);

  useEffect(() => {
    let active = true;
    const pollAlerts = () => {
      void fetchLiveUkraineAlerts().then((snap) => {
        if (!active) return;
        const isNowAlert = lookupOblastAlert(snap.oblastAlerts, selectedLocation.oblast);
        if (prevOblastAlertRef.current === true && !isNowAlert && skippedNotice) {
          // Відбій тривоги після перенесення будильника — надсилаємо пуш ЗІ ЗВУКОМ
          void sendSmartPush({
            kind: 'alert_lifted',
            title: `Відбій тривоги · ${selectedLocation.oblast}`,
            body: `Будильник ${skippedNotice.postponedToTime} готовий до спрацювання.`,
            tag: 'alert-lifted',
            melodyName: settings.melody,
            vibrationEnabled: settings.vibrationEnabled,
          });
          if (accessKey && cloudVaultId) {
            void logCloudPushEvent(accessKey, cloudVaultId, {
              event_type: 'alert_lifted',
              alarm_time: skippedNotice.postponedToTime,
              postponed_to: null,
              sound_enabled: true,
              reason: `Відбій тривоги (${selectedLocation.oblast})`,
            }).then(() => fetchCloudPushEvents(accessKey, cloudVaultId).then(setCloudPushEvents));
          }
        }
        prevOblastAlertRef.current = isNowAlert;
        setAlertsSnapshot(snap);
      });
    };
    pollAlerts();
    const timerId = window.setInterval(pollAlerts, 30_000);
    return () => {
      active = false;
      window.clearInterval(timerId);
    };
  }, [accessKey, cloudVaultId, selectedLocation.oblast, settings.melody, settings.vibrationEnabled, skippedNotice]);

  const toggleAlarm = useCallback((id: string) => {
    unlockAudioContext();
    setAlarms((prev) => prev.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item)));
  }, []);

  const addAlarm = useCallback(
    (time: string, label?: string, conditions?: ConditionKey[]) => {
      unlockAudioContext();
      void requestPushPermission().then(setPushPermission);
      const cleanTime = time.trim() || '07:30';
      const chosenConditions = conditions ?? activeConditions;
      const orderedDays = WEEK_DAYS.filter((d) => activeDays.includes(d));
      const isWeekdaysOnly =
        orderedDays.length === 5 &&
        orderedDays.every((d) => d === 'Пн' || d === 'Вт' || d === 'Ср' || d === 'Чт' || d === 'Пт');
      const isWeekendOnly = orderedDays.length === 2 && orderedDays[0] === 'Сб' && orderedDays[1] === 'Нд';
      const daysLabel =
        orderedDays.length === 7 || orderedDays.length === 0
          ? 'Щодня'
          : isWeekdaysOnly
            ? 'Пн–Пт'
            : isWeekendOnly
              ? 'Сб–Нд'
              : orderedDays.join(', ');
      const locSubtitle = formatLocationSubtitle(selectedLocation);

      setAlarms((prev) => [
        {
          id: `alarm-${Date.now()}`,
          time: cleanTime,
          label: label?.trim() || locSubtitle,
          locationLabel: locSubtitle,
          oblastNameUa: selectedLocation.oblast,
          lat: selectedLocation.lat,
          lon: selectedLocation.lon,
          enabled: true,
          conditions: [...chosenConditions],
          days: daysLabel,
        },
        ...prev,
      ]);
    },
    [activeConditions, activeDays, selectedLocation],
  );

  const deleteAlarm = useCallback((id: string) => {
    setAlarms((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const dismissRingingAlarm = useCallback(() => {
    stopAlarmLoop();
    setRingingAlarm(null);
  }, []);

  const dismissSkippedNotice = useCallback(() => {
    setSkippedNotice(null);
  }, []);

  const snoozeRingingAlarm = useCallback(
    (minutes = 5) => {
      stopAlarmLoop();
      const target = new Date(Date.now() + minutes * 60_000);
      const snoozeTime = formatNowHHMM(target);
      const locSubtitle = ringingAlarm?.locationLabel || formatLocationSubtitle(selectedLocation);
      const conds = ringingAlarm?.conditions ?? ['alert'];
      setAlarms((prev) => [
        {
          id: `snooze-${Date.now()}`,
          time: snoozeTime,
          label: `Відкладено (+${minutes} хв)`,
          locationLabel: locSubtitle,
          oblastNameUa: ringingAlarm?.oblastNameUa ?? selectedLocation.oblast,
          lat: ringingAlarm?.lat ?? selectedLocation.lat,
          lon: ringingAlarm?.lon ?? selectedLocation.lon,
          enabled: true,
          conditions: [...conds],
          days: `Відкладено (+${minutes} хв)`,
        },
        ...prev,
      ]);
      setRingingAlarm(null);
    },
    [ringingAlarm, selectedLocation],
  );

  const triggerTestAlarm = useCallback(
    async (alarm?: AlarmItem) => {
      unlockAudioContext();
      const targetAlarm: AlarmItem = alarm ?? {
        id: `test-${Date.now()}`,
        time: formatNowHHMM(new Date()),
        label: 'Тест будильника',
        locationLabel: formatLocationSubtitle(selectedLocation),
        oblastNameUa: selectedLocation.oblast,
        lat: selectedLocation.lat,
        lon: selectedLocation.lon,
        enabled: true,
        conditions: activeConditions,
        days: 'Сьогодні',
      };
      await evaluateAndTriggerAlarm(targetAlarm);
    },
    [activeConditions, evaluateAndTriggerAlarm, selectedLocation],
  );

  const toggleDay = useCallback((day: DayCode) => {
    setActiveDays((prev) => (prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day]));
  }, []);

  const shiftActiveDay = useCallback((direction: -1 | 1) => {
    setActiveDays((prev) => {
      const current = prev[0] ?? 'Пн';
      const idx = WEEK_DAYS.indexOf(current);
      const nextIdx = (idx + direction + WEEK_DAYS.length) % WEEK_DAYS.length;
      const nextDay = WEEK_DAYS[nextIdx];
      return prev.includes(nextDay) ? prev : [...prev, nextDay];
    });
  }, []);

  const toggleCondition = useCallback((condition: ConditionKey) => {
    setActiveConditions((prev) =>
      prev.includes(condition) ? prev.filter((item) => item !== condition) : [...prev, condition],
    );
  }, []);

  const resetConditions = useCallback(() => {
    setActiveConditions(['alert', 'rain']);
  }, []);

  const applySmartAlarm = useCallback(
    (chip: SmartAlarmChip) => {
      const locSubtitle = formatLocationSubtitle(selectedLocation);
      setAlarms((prev) => {
        const existing = prev.find((item) => item.time === chip.time);
        if (existing) {
          return prev.map((item) =>
            item.time === chip.time
              ? {
                  ...item,
                  enabled: true,
                  conditions: chip.conditions,
                  days: chip.days,
                  locationLabel: locSubtitle,
                  oblastNameUa: selectedLocation.oblast,
                  lat: selectedLocation.lat,
                  lon: selectedLocation.lon,
                }
              : item,
          );
        }
        return [
          {
            id: `alarm-${chip.time.replace(':', '')}-${Date.now()}`,
            time: chip.time,
            label: locSubtitle,
            locationLabel: locSubtitle,
            oblastNameUa: selectedLocation.oblast,
            lat: selectedLocation.lat,
            lon: selectedLocation.lon,
            enabled: true,
            conditions: chip.conditions,
            days: chip.days,
          },
          ...prev,
        ];
      });
    },
    [selectedLocation],
  );

  const sendBotPrompt = useCallback(
    async (rawText: string): Promise<{ ok: boolean; error?: string }> => {
      if (!isAccessKeyActive || !accessKeyHash) {
        return {
          ok: false,
          error: 'Для доступу до ШІ-бота активуйте дійсний ключ доступу.',
        };
      }
      const trimmed = rawText.trim();
      if (!trimmed) {
        return {
          ok: false,
          error: 'Введіть повідомлення або запишіть голос для ШІ-помічника.',
        };
      }

      const nowTime = new Date().toLocaleTimeString('uk-UA', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        sender: 'user',
        text: trimmed,
        timestamp: nowTime,
      };
      const historySnapshot = messages.map((m) => ({ sender: m.sender, text: m.text }));
      setMessages((prev) => [...prev, userMsg]);
      setIsBotLoading(true);

      const isRegionAlert = lookupOblastAlert(alertsSnapshot.oblastAlerts, selectedLocation.oblast);

      const locDateTime = formatLocationDateTime(weather.timezone, new Date());

      try {
        const reply = await askAiAssistant({
          prompt: trimmed,
          history: historySnapshot,
          regionName: currentRegion.name,
          currentDateTime: locDateTime.fullLabel,
          currentTimeHHMM: locDateTime.timeHHMM,
          temperatureLabel: weather.temperatureLabel,
          isAlertActive: isRegionAlert,
          routeMinutes: routeSummary.durationMin,
          alarms,
          geminiApiKey: settings.geminiApiKey,
          n8nWebhookUrl: settings.n8nWebhookUrl,
          accessKeyHash,
        });

        const botMsg: ChatMessage = {
          id: `bot-${Date.now() + 1}`,
          sender: 'bot',
          text: reply.text,
          timestamp: nowTime,
          providerBadge: reply.provider,
          smartAlarmChip: reply.chip,
        };
        setMessages((prev) => [...prev, botMsg]);

        if (reply.action?.type === 'delete') {
          const targetTime = reply.action.time;
          setAlarms((prev) => prev.filter((item) => item.time !== targetTime));
        } else if (reply.action?.type === 'toggle') {
          const targetTime = reply.action.time;
          const nextEnabled = reply.action.enabled ?? false;
          setAlarms((prev) =>
            prev.map((item) => (item.time === targetTime ? { ...item, enabled: nextEnabled } : item)),
          );
        } else if (reply.chip) {
          applySmartAlarm(reply.chip);
        }

        return { ok: true };
      } finally {
        setIsBotLoading(false);
      }
    },
    [
      accessKeyHash,
      alarms,
      alertsSnapshot.oblastAlerts,
      applySmartAlarm,
      currentRegion.name,
      isAccessKeyActive,
      messages,
      routeSummary.durationMin,
      selectedLocation.oblast,
      settings.geminiApiKey,
      settings.n8nWebhookUrl,
      weather.temperatureLabel,
      weather.timezone,
    ],
  );

  const addLesson = useCallback((lesson: Omit<LessonItem, 'id'>) => {
    setLessons((prev) => [...prev, { ...lesson, id: `les-${Date.now()}` }]);
  }, []);

  const deleteLesson = useCallback((id: string) => {
    setLessons((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const setGridDensity = useCallback((gridDensity: GridDensity) => {
    setSettings((prev) => ({ ...prev, gridDensity }));
  }, []);

  const setActiveTile = useCallback((activeTileId: string) => {
    setSettings((prev) => ({ ...prev, activeTileId }));
  }, []);

  const setSelectedLocation = useCallback((location: SelectedLocation) => {
    setSettings((prev) => ({
      ...prev,
      activeTileId: 'location',
      selectedLocation: location,
    }));

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        const ch = new BroadcastChannel(LOCATION_SYNC_CHANNEL);
        ch.postMessage({ type: 'LOCATION_UPDATED', location });
        ch.close();
      } catch {
        // Ignore BroadcastChannel errors
      }
    }
  }, []);

  const openMapPickerTab = useCallback(() => {
    setSettings((prev) => ({ ...prev, activeTileId: 'location' }));
    if (typeof window !== 'undefined') {
      window.open('/map-picker', '_blank');
    }
  }, []);

  const cycleRegion = useCallback(() => {
    setSettings((prev) => {
      const nextIndex = (prev.regionIndex + 1) % MOCK_REGIONS.length;
      const preset = MOCK_REGIONS[nextIndex];
      const parts = preset.shortSubtitle.split('·').map((s) => s.trim());
      const nextLoc: SelectedLocation = {
        oblast: preset.oblastNameUa,
        oblastShort: parts[0] || preset.oblastNameUa,
        raion: preset.name,
        raionShort: parts[1] || preset.name,
        settlement: preset.name,
        lat: preset.lat,
        lon: preset.lon,
      };
      return {
        ...prev,
        activeTileId: 'location',
        regionIndex: nextIndex,
        selectedLocation: nextLoc,
      };
    });
  }, []);

  const toggleSettingFlag = useCallback((key: 'alertsEnabled' | 'weatherEnabled' | 'vibrationEnabled') => {
    setSettings((prev) => {
      const nextVal = !prev[key];
      if (key === 'vibrationEnabled' && nextVal && typeof navigator !== 'undefined') {
        navigator.vibrate?.(80);
      }
      return { ...prev, [key]: nextVal };
    });
  }, []);

  const cycleMelody = useCallback(() => {
    setSettings((prev) => {
      const nextMelody = prev.melody === 'Тихий схід' ? 'М’який дзвін' : 'Тихий схід';
      playTestChime(nextMelody);
      return {
        ...prev,
        activeTileId: 'melody',
        melody: nextMelody,
      };
    });
  }, []);

  const toggleThemeLabel = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      activeTileId: 'theme',
      themeLabel: prev.themeLabel === 'Світла' ? 'Контраст' : 'Світла',
    }));
  }, []);

  const toggleLanguage = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      activeTileId: 'theme',
      language: prev.language === 'uk' ? 'en' : 'uk',
    }));
  }, []);

  const updateApiConfig = useCallback(
    (
      patch: Partial<
        Pick<
          AppSettingsState,
          'orsApiKey' | 'orsWebhookUrl' | 'geminiApiKey' | 'voiceApiKey' | 'n8nWebhookUrl' | 'transportProfile'
        >
      >,
    ) => {
      setSettings((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const buildCloudSnapshot = useCallback(
    (): CloudVaultSnapshot => ({
      alarms,
      activeDays,
      activeConditions,
      lessons,
      settings: {
        gridDensity: settings.gridDensity,
        activeTileId: settings.activeTileId,
        regionIndex: settings.regionIndex,
        selectedLocation: settings.selectedLocation,
        alertsEnabled: settings.alertsEnabled,
        weatherEnabled: settings.weatherEnabled,
        melody: settings.melody,
        vibrationEnabled: settings.vibrationEnabled,
        language: settings.language,
        themeLabel: settings.themeLabel,
        transportProfile: settings.transportProfile,
      },
      syncedAt: new Date().toISOString(),
    }),
    [activeConditions, activeDays, alarms, lessons, settings],
  );

  const applyCloudState = useCallback((cloud: CloudVaultSnapshot) => {
    isHydratingCloudRef.current = true;
    if (Array.isArray(cloud.alarms) && cloud.alarms.length > 0) setAlarms(cloud.alarms);
    if (Array.isArray(cloud.activeDays) && cloud.activeDays.length > 0) setActiveDays(cloud.activeDays);
    if (Array.isArray(cloud.activeConditions)) setActiveConditions(cloud.activeConditions);
    if (Array.isArray(cloud.lessons) && cloud.lessons.length > 0) setLessons(cloud.lessons);
    if (cloud.settings) {
      setSettings((prev) => ({
        ...prev,
        ...cloud.settings,
        selectedLocation: cloud.settings.selectedLocation?.oblastShort
          ? cloud.settings.selectedLocation
          : prev.selectedLocation,
      }));
    }
    window.setTimeout(() => {
      isHydratingCloudRef.current = false;
    }, 300);
  }, []);

  // Автоперевірка збереженого ключа Supabase при завантаженні сторінки (видалений/прострочений ключ анулюється)
  useEffect(() => {
    if (!accessKey || cloudVaultId) return undefined;
    let active = true;
    void Promise.all([verifyAndConnectVault(accessKey, buildCloudSnapshot()), hashAccessKey(accessKey)]).then(
      ([res, keyHash]) => {
        if (!active) return;
        if (res.ok && res.vaultId) {
          setCloudVaultId(res.vaultId);
          setAccessKeyHash(keyHash);
          setAccessKeyExpiresAt(res.expiresAt ?? null);
          setCloudSyncStatus('synced');
          setLastCloudSyncAt(formatNowHHMM(new Date()));
          if (res.mode === 'loaded' && res.state) {
            applyCloudState(res.state);
          }
          void fetchCloudPushEvents(accessKey, res.vaultId).then((events) => {
            if (active) setCloudPushEvents(events);
          });
        } else {
          // Ключ видалено або термін його дії закінчився — блокуємо доступ і скидаємо локальну копію
          setAccessKey(null);
          setAccessKeyHash(null);
          setCloudVaultId(null);
          setAccessKeyExpiresAt(null);
          setCloudSyncStatus('local');
          try {
            window.localStorage.removeItem(ACCESS_KEY_STORAGE);
          } catch {
            // Ignore storage error
          }
        }
      },
    );
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessKey, cloudVaultId]);

  // Автоматичне збереження змін у Supabase із затримкою 900 мс
  useEffect(() => {
    if (!accessKey || !cloudVaultId || isHydratingCloudRef.current) return undefined;
    const timer = window.setTimeout(() => {
      setCloudSyncStatus('syncing');
      void saveVaultState(accessKey, buildCloudSnapshot()).then((res) => {
        if (res.ok) {
          setCloudSyncStatus('synced');
          setLastCloudSyncAt(formatNowHHMM(new Date()));
        } else {
          setCloudSyncStatus('error');
        }
      });
    }, 900);
    return () => window.clearTimeout(timer);
  }, [accessKey, activeConditions, activeDays, alarms, buildCloudSnapshot, cloudVaultId, settings]);

  const connectAccessKey = useCallback(
    async (rawKey: string): Promise<{ ok: boolean; mode?: 'loaded' | 'created'; error?: string }> => {
      const clean = normalizeAccessKey(rawKey);
      if (clean.length < 4) {
        return { ok: false, error: 'Введіть ключ щонайменше з 4 символів.' };
      }
      setCloudSyncStatus('syncing');
      const [res, keyHash] = await Promise.all([
        verifyAndConnectVault(clean, buildCloudSnapshot()),
        hashAccessKey(clean),
      ]);
      if (!res.ok || !res.vaultId) {
        setCloudSyncStatus('local');
        return { ok: false, error: res.error ?? 'Невірний ключ доступу або термін його дії закінчився.' };
      }
      setAccessKey(clean);
      setAccessKeyHash(keyHash);
      setCloudVaultId(res.vaultId);
      setAccessKeyExpiresAt(res.expiresAt ?? null);
      setCloudSyncStatus('synced');
      setLastCloudSyncAt(formatNowHHMM(new Date()));
      try {
        window.localStorage.setItem(ACCESS_KEY_STORAGE, clean);
      } catch {
        // Ignore storage error
      }
      if (res.mode === 'loaded' && res.state) {
        applyCloudState(res.state);
      }
      const events = await fetchCloudPushEvents(clean, res.vaultId);
      setCloudPushEvents(events);
      // Тихе пуш-сповіщення без звуку про активацію ключа
      void sendSmartPush({
        kind: 'info_silent',
        title: 'AlarmAlert · Ключ активовано',
        body: 'ШІ-бот розблоковано, синхронізацію з Supabase увімкнено.',
        tag: 'sync-connected',
      });
      return { ok: true, mode: res.mode };
    },
    [applyCloudState, buildCloudSnapshot],
  );

  const syncCloudNow = useCallback(async () => {
    if (!accessKey) return false;
    setCloudSyncStatus('syncing');
    const saved = await saveVaultState(accessKey, buildCloudSnapshot());
    if (saved.ok) {
      setCloudSyncStatus('synced');
      setLastCloudSyncAt(formatNowHHMM(new Date()));
      if (cloudVaultId) {
        const events = await fetchCloudPushEvents(accessKey, cloudVaultId);
        setCloudPushEvents(events);
      }
      return true;
    }
    setCloudSyncStatus('error');
    return false;
  }, [accessKey, buildCloudSnapshot, cloudVaultId]);

  const disconnectAccessKey = useCallback(() => {
    setAccessKey(null);
    setAccessKeyHash(null);
    setCloudVaultId(null);
    setAccessKeyExpiresAt(null);
    setCloudSyncStatus('local');
    setLastCloudSyncAt(null);
    setCloudPushEvents([]);
    try {
      window.localStorage.removeItem(ACCESS_KEY_STORAGE);
    } catch {
      // Ignore storage error
    }
  }, []);

  const enablePushNotifications = useCallback(async () => {
    const perm = await requestPushPermission();
    setPushPermission(perm);
    if (perm === 'granted') {
      void sendSmartPush({
        kind: 'info_silent',
        title: 'Пуш-сповіщення AlarmAlert увімкнено',
        body: 'Дзвінки та відбій — зі звуком; перенесення +5 хв — тихо без звуку.',
        tag: 'push-enabled',
      });
    }
    return perm;
  }, []);

  const sendTestPush = useCallback(
    async (mode: 'loud' | 'silent') => {
      unlockAudioContext();
      let perm = getPushPermissionState();
      if (perm === 'default') {
        perm = await requestPushPermission();
        setPushPermission(perm);
      }
      const nowTime = formatNowHHMM(new Date());
      if (mode === 'loud') {
        playTestChime(settings.melody);
        const res = await sendSmartPush({
          kind: 'ring',
          title: `Будильник ${nowTime} — Тест зі звуком`,
          body: `${formatLocationSubtitle(selectedLocation)} · Гучний пуш + вібрація`,
          tag: 'test-loud-push',
          melodyName: settings.melody,
          vibrationEnabled: settings.vibrationEnabled,
        });
        if (accessKey && cloudVaultId) {
          void logCloudPushEvent(accessKey, cloudVaultId, {
            event_type: 'test_loud',
            alarm_time: nowTime,
            postponed_to: null,
            sound_enabled: true,
            reason: 'Тест гучного пуш-сповіщення',
          }).then(() => fetchCloudPushEvents(accessKey, cloudVaultId).then(setCloudPushEvents));
        }
        return res;
      }
      const postponedTo = addMinutesToHHMM(nowTime, 5);
      const res = await sendSmartPush({
        kind: 'postponed_silent',
        title: `Будильник ${nowTime} перенесено на ${postponedTo} (+5 хв)`,
        body: `Тихий пуш БЕЗ звуку · Тест автоперенесення при тривозі (${selectedLocation.oblast})`,
        tag: 'test-silent-push',
        vibrationEnabled: false,
      });
      if (accessKey && cloudVaultId) {
        void logCloudPushEvent(accessKey, cloudVaultId, {
          event_type: 'test_silent',
          alarm_time: nowTime,
          postponed_to: postponedTo,
          sound_enabled: false,
          reason: `Тихе перенесення +5 хв (${selectedLocation.oblast})`,
        }).then(() => fetchCloudPushEvents(accessKey, cloudVaultId).then(setCloudPushEvents));
      }
      return res;
    },
    [accessKey, cloudVaultId, selectedLocation, settings.melody, settings.vibrationEnabled],
  );

  const resetAllLocalData = useCallback(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(STORAGE_KEY);
    }
    setAlarms(MOCK_INITIAL_ALARMS);
    setActiveDays(['Пн', 'Вт', 'Ср', 'Пт']);
    setActiveConditions(['alert', 'rain']);
    setMessages(MOCK_INITIAL_MESSAGES);
    setLessons(MOCK_INITIAL_LESSONS);
    setSettings(MOCK_INITIAL_SETTINGS);
  }, []);

  const value = useMemo(
    () => ({
      alarms,
      activeDays,
      activeConditions,
      messages,
      lessons,
      settings,
      currentRegion,
      selectedLocation,
      weather,
      alertsSnapshot,
      routeSummary,
      ringingAlarm,
      skippedNotice,
      isBotLoading,
      isRouteLoading,
      accessKey,
      accessKeyHash,
      accessKeyExpiresAt,
      isAccessKeyActive,
      cloudSyncStatus,
      lastCloudSyncAt,
      cloudPushEvents,
      isAuthModalOpen,
      pushPermission,
      setAuthModalOpen,
      connectAccessKey,
      syncCloudNow,
      disconnectAccessKey,
      enablePushNotifications,
      sendTestPush,
      toggleAlarm,
      addAlarm,
      deleteAlarm,
      dismissRingingAlarm,
      dismissSkippedNotice,
      snoozeRingingAlarm,
      triggerTestAlarm,
      toggleDay,
      shiftActiveDay,
      toggleCondition,
      resetConditions,
      applySmartAlarm,
      sendBotPrompt,
      addLesson,
      deleteLesson,
      setGridDensity,
      setActiveTile,
      cycleRegion,
      setSelectedLocation,
      openMapPickerTab,
      toggleSettingFlag,
      cycleMelody,
      toggleThemeLabel,
      toggleLanguage,
      updateApiConfig,
      refreshLiveWeather,
      refreshLiveAlerts,
      refreshRoute,
      resetAllLocalData,
    }),
    [
      accessKey,
      accessKeyHash,
      accessKeyExpiresAt,
      isAccessKeyActive,
      alarms,
      activeDays,
      activeConditions,
      messages,
      lessons,
      settings,
      currentRegion,
      selectedLocation,
      weather,
      alertsSnapshot,
      routeSummary,
      ringingAlarm,
      skippedNotice,
      isBotLoading,
      isRouteLoading,
      cloudSyncStatus,
      lastCloudSyncAt,
      cloudPushEvents,
      isAuthModalOpen,
      pushPermission,
      connectAccessKey,
      syncCloudNow,
      disconnectAccessKey,
      enablePushNotifications,
      sendTestPush,
      toggleAlarm,
      addAlarm,
      deleteAlarm,
      dismissRingingAlarm,
      dismissSkippedNotice,
      snoozeRingingAlarm,
      triggerTestAlarm,
      toggleDay,
      shiftActiveDay,
      toggleCondition,
      resetConditions,
      applySmartAlarm,
      sendBotPrompt,
      addLesson,
      deleteLesson,
      setGridDensity,
      setActiveTile,
      cycleRegion,
      setSelectedLocation,
      openMapPickerTab,
      toggleSettingFlag,
      cycleMelody,
      toggleThemeLabel,
      toggleLanguage,
      updateApiConfig,
      refreshLiveWeather,
      refreshLiveAlerts,
      refreshRoute,
      resetAllLocalData,
    ],
  );

  return <AlarmStoreContext.Provider value={value}>{children}</AlarmStoreContext.Provider>;
};
