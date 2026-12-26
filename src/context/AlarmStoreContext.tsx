import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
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
import {
  DEFAULT_SELECTED_LOCATION,
  formatLocationSubtitle,
  reverseGeocodeUa,
  type SelectedLocation,
} from '../services/geocodingApi';
import {
  stopNativeFullScreenAlarm,
  syncNativeAlarmClock,
  triggerNativeFullScreenAlarm,
} from '../services/nativeAlarmPlugin';
import { getDevicePosition } from '../services/nativeDevice';
import {
  getOneSignalStatus,
  initOneSignalNative,
  loginOneSignalUser,
  logoutOneSignalUser,
  requestOneSignalPermission,
  type OneSignalStatus,
} from '../services/oneSignalService';
import {
  cancelNativeScheduledAlarm,
  getPushPermissionState,
  registerPushServiceWorker,
  requestPushPermission,
  sendSmartPush,
  type PushPermissionState,
} from '../services/pushService';
import { fetchCommuteRoute, type RouteSummary, type TransportProfile } from '../services/routeApi';
import { startAlarmLoop, stopAlarmLoop, unlockAudioContext } from '../services/soundService';
import { supabase } from '../services/supabaseClient';
import {
  deleteUserAlarm,
  fetchSharedRegions,
  fetchUserAlarms,
  fetchUserChatMessages,
  fetchUserSettings,
  insertUserAlarm,
  insertUserChatMessage,
  updateUserAlarm,
  upsertUserSettings,
} from '../services/supabaseData';
import { fetchLiveWeather, formatLocationDateTime, type WeatherResult } from '../services/weatherApi';

import { AlarmStoreContext, type AuthUserInfo } from './useAlarmStore';

const MELODIES = ['Тихий схід', 'Мʼякий дзвін', 'Ранковий пульс', 'Кришталевий тон'];

const DEFAULT_FALLBACK_REGION: RegionOption = {
  name: 'Житомирський р-н',
  nameEn: 'Zhytomyr District',
  oblastNameUa: 'Житомирська область',
  shortSubtitle: 'Житомирська обл. · Житомирський р-н',
  temperature: '—',
  hasActiveAlert: false,
  lat: DEFAULT_SELECTED_LOCATION.lat,
  lon: DEFAULT_SELECTED_LOCATION.lon,
  startLonLat: [DEFAULT_SELECTED_LOCATION.lon, DEFAULT_SELECTED_LOCATION.lat],
};

const DEFAULT_SETTINGS: AppSettingsState = {
  regionIndex: 0,
  selectedLocation: DEFAULT_SELECTED_LOCATION,
  alertsEnabled: true,
  weatherEnabled: true,
  vibrationEnabled: true,
  melody: 'Тихий схід',
  themeLabel: 'Світла',
  gridDensity: '3x3',
  activeTileId: 'location',
  language: 'uk',
  transportProfile: 'foot-walking',
  orsApiKey: '',
  orsWebhookUrl: '',
  geminiApiKey: '',
  voiceApiKey: '',
  n8nWebhookUrl: '',
};

const DEFAULT_ONESIGNAL_STATUS: OneSignalStatus = {
  isNative: Capacitor.isNativePlatform(),
  configured: false,
  initialized: false,
  permissionGranted: false,
  subscriptionId: null,
};

function buildInitialAlertsSnapshot(): AlertsSnapshot {
  const oblastAlerts: Record<string, boolean> = {};
  for (const ob of UKRAINE_OBLASTS) {
    oblastAlerts[ob.nameUa] = ob.nameUa === 'Донецька область' || ob.nameUa === 'Луганська область';
  }
  return {
    oblastAlerts,
    source: 'Cached Fallback',
    updatedAt: '—',
  };
}

function formatDaysLabel(days: DayCode[]): string {
  if (days.length === 7) return 'Щодня';
  if (
    days.length === 5 &&
    days.includes('Пн') &&
    days.includes('Вт') &&
    days.includes('Ср') &&
    days.includes('Чт') &&
    days.includes('Пт')
  ) {
    return 'Пн–Пт';
  }
  if (days.length === 0) return 'Одноразово';
  return days.join(', ');
}

function formatNowHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function doesAlarmMatchToday(daysLabel: string, jsDay: number): boolean {
  const dayCodeByJs: Record<number, DayCode> = {
    0: 'Нд',
    1: 'Пн',
    2: 'Вт',
    3: 'Ср',
    4: 'Чт',
    5: 'Пт',
    6: 'Сб',
  };
  const todayCode = dayCodeByJs[jsDay];
  const lower = daysLabel.toLowerCase();
  if (
    lower.includes('щодня') ||
    lower.includes('сьогодні') ||
    lower.includes('одноразово') ||
    lower.includes('відкладено')
  ) {
    return true;
  }
  if (lower.includes('пн–пт') || lower.includes('пн-пт')) {
    return jsDay >= 1 && jsDay <= 5;
  }
  return daysLabel.includes(todayCode);
}

function localizeAuthError(rawMessage: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'Невірна електронна пошта або пароль.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Підтвердіть електронну пошту за посиланням у листі перед входом.';
  }
  if (lower.includes('user already registered')) {
    return 'Користувач із такою поштою вже зареєстрований. Спробуйте увійти.';
  }
  if (lower.includes('password should be at least')) {
    return 'Пароль має містити щонайменше 6 символів.';
  }
  if (lower.includes('provider is not enabled') || lower.includes('unsupported provider')) {
    return 'Провайдер Google OAuth ще не активований у панелі Supabase (Authentication → Providers → Google).';
  }
  if (lower.includes('rate limit')) {
    return 'Забагато спроб. Зачекайте хвилину та повторіть.';
  }
  return rawMessage;
}

export const AlarmStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authUser, setAuthUser] = useState<AuthUserInfo | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);

  const [dataLoading, setDataLoading] = useState<boolean>(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [regions, setRegions] = useState<RegionOption[]>([]);
  const [alarms, setAlarms] = useState<AlarmItem[]>([]);
  const [activeDays, setActiveDays] = useState<DayCode[]>([...WEEK_DAYS]);
  const [activeConditions, setActiveConditions] = useState<ConditionKey[]>(['alert', 'rain']);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [lessons, setLessons] = useState<LessonItem[]>([]);
  const [settings, setSettings] = useState<AppSettingsState>(DEFAULT_SETTINGS);

  const [isAccountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const [pushPermission, setPushPermission] = useState<PushPermissionState>(() => getPushPermissionState());
  const [oneSignalStatus, setOneSignalStatus] = useState<OneSignalStatus>(DEFAULT_ONESIGNAL_STATUS);

  const selectedLocation = settings.selectedLocation ?? DEFAULT_SELECTED_LOCATION;

  const currentRegion = useMemo<RegionOption>(() => {
    const base = regions[settings.regionIndex] ?? regions[0] ?? DEFAULT_FALLBACK_REGION;
    return {
      ...base,
      name: selectedLocation.raion || selectedLocation.oblastShort || base.name,
      oblastNameUa: selectedLocation.oblast || base.oblastNameUa,
      shortSubtitle: formatLocationSubtitle(selectedLocation),
      lat: selectedLocation.lat,
      lon: selectedLocation.lon,
      startLonLat: [selectedLocation.lon, selectedLocation.lat],
    };
  }, [regions, selectedLocation, settings.regionIndex]);

  const [weather, setWeather] = useState<WeatherResult>({
    temperatureC: 0,
    temperatureLabel: '—',
    isRaining: false,
    isFreezing: false,
    timezone: 'Europe/Kyiv',
    source: 'Fallback',
    updatedAt: '—',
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

  const triggeredMinuteKeysRef = useRef<Set<string>>(new Set());
  const prevOblastAlertRef = useRef<boolean | null>(null);
  const isHydratingSettingsRef = useRef<boolean>(false);
  const hasLoadedSettingsRef = useRef<boolean>(false);

  // Реєстрація Service Worker + ініціалізація OneSignal SDK на нативній платформі
  useEffect(() => {
    void registerPushServiceWorker();
    void initOneSignalNative().then(() => getOneSignalStatus().then(setOneSignalStatus));
  }, []);

  // Розблокування Web Audio API на першій взаємодії користувача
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

  const clearPrivateMemory = useCallback(() => {
    stopAlarmLoop();
    setRingingAlarm(null);
    setSkippedNotice(null);
    setAlarms([]);
    setMessages([]);
    setLessons([]);
    setRegions([]);
    setActiveDays([...WEEK_DAYS]);
    setActiveConditions(['alert', 'rain']);
    setSettings(DEFAULT_SETTINGS);
    setDataError(null);
    setDataLoading(false);
    hasLoadedSettingsRef.current = false;
  }, []);

  // Завантаження ВСІХ прикладних даних із PostgreSQL Supabase для поточного користувача
  const loadUserDataFromSupabase = useCallback(async (userId: string) => {
    setDataLoading(true);
    setDataError(null);
    isHydratingSettingsRef.current = true;
    try {
      const [dbRegions, dbAlarms, dbSettings, dbMessages] = await Promise.all([
        fetchSharedRegions(),
        fetchUserAlarms(),
        fetchUserSettings(userId),
        fetchUserChatMessages(),
      ]);

      setRegions(dbRegions);
      setAlarms(dbAlarms);
      setMessages(dbMessages);

      if (dbSettings) {
        setSettings((prev) => ({
          ...prev,
          ...dbSettings.settings,
        }));
        setActiveDays(dbSettings.activeDays);
        setActiveConditions(dbSettings.activeConditions);
      } else {
        setSettings(DEFAULT_SETTINGS);
        setActiveDays([...WEEK_DAYS]);
        setActiveConditions(['alert', 'rain']);
        // Створюємо початковий рядок налаштувань для нового користувача в Supabase
        await upsertUserSettings(userId, DEFAULT_SETTINGS, [...WEEK_DAYS], ['alert', 'rain']);
      }
      hasLoadedSettingsRef.current = true;
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Не вдалося завантажити дані з Supabase.');
    } finally {
      setDataLoading(false);
      window.setTimeout(() => {
        isHydratingSettingsRef.current = false;
      }, 250);
    }
  }, []);

  // Підписка на сесію Supabase Auth
  useEffect(() => {
    let active = true;

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const session = data.session;
        if (session?.user) {
          setAuthUser({ id: session.user.id, email: session.user.email ?? null });
          setAuthToken(session.access_token);
          void loadUserDataFromSupabase(session.user.id);
          void loginOneSignalUser(session.user.id).then(() => getOneSignalStatus().then(setOneSignalStatus));
          if (Capacitor.isNativePlatform()) {
            void requestPushPermission().then(setPushPermission);
          }
        } else {
          setAuthUser(null);
          setAuthToken(null);
          clearPrivateMemory();
        }
      })
      .catch(() => {
        if (!active) return;
        setAuthUser(null);
        setAuthToken(null);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      if (session?.user) {
        setAuthUser({ id: session.user.id, email: session.user.email ?? null });
        setAuthToken(session.access_token);
        void loadUserDataFromSupabase(session.user.id);
        void loginOneSignalUser(session.user.id).then(() => getOneSignalStatus().then(setOneSignalStatus));
      } else {
        setAuthUser(null);
        setAuthToken(null);
        clearPrivateMemory();
        void logoutOneSignalUser();
      }
      setAuthLoading(false);
    });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [clearPrivateMemory, loadUserDataFromSupabase]);

  // Обробка нативного deep-link callback (com.alarmalert.app://auth-callback) після Google OAuth у Chrome Custom Tabs
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let listenerHandle: { remove: () => Promise<void> } | null = null;

    void CapApp.addListener('appUrlOpen', async ({ url }) => {
      if (!url || !url.startsWith('com.alarmalert.app://auth-callback')) return;
      void Browser.close().catch(() => undefined);
      try {
        const parsed = new URL(url);
        const code = parsed.searchParams.get('code');
        if (code) {
          await supabase.auth.exchangeCodeForSession(code);
          return;
        }
        const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ''));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
        }
      } catch {
        // Non-fatal: користувач може повторити вхід
      }
    }).then((handle) => {
      listenerHandle = handle;
    });

    return () => {
      if (listenerHandle) {
        void listenerHandle.remove();
      }
    };
  }, []);

  // Автозбереження змін user_settings у PostgreSQL Supabase (debounce 500 мс)
  useEffect(() => {
    if (!authUser || !hasLoadedSettingsRef.current || isHydratingSettingsRef.current) return undefined;
    const timer = window.setTimeout(() => {
      void upsertUserSettings(authUser.id, settings, activeDays, activeConditions).catch((err) => {
        setDataError(err instanceof Error ? err.message : 'Помилка збереження налаштувань у Supabase.');
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [activeConditions, activeDays, authUser, settings]);

  const refreshFromSupabase = useCallback(async () => {
    if (!authUser) return;
    await loadUserDataFromSupabase(authUser.id);
  }, [authUser, loadUserDataFromSupabase]);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        return { ok: false, error: localizeAuthError(error.message) };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Немає звʼязку із сервером Supabase Auth.' };
    }
  }, []);

  const signUpWithEmail = useCallback(async (email: string, password: string) => {
    try {
      const redirectTo =
        typeof window !== 'undefined' && !Capacitor.isNativePlatform() ? `${window.location.origin}/alarms` : undefined;
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: redirectTo ? { emailRedirectTo: redirectTo } : undefined,
      });
      if (error) {
        return { ok: false, error: localizeAuthError(error.message) };
      }
      return { ok: true, needsEmailConfirmation: !data.session };
    } catch {
      return { ok: false, error: 'Немає звʼязку із сервером Supabase Auth.' };
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    try {
      if (Capacitor.isNativePlatform()) {
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: 'com.alarmalert.app://auth-callback',
            skipBrowserRedirect: true,
            queryParams: { prompt: 'select_account' },
          },
        });
        if (error) {
          return { ok: false, error: localizeAuthError(error.message) };
        }
        if (data?.url) {
          await Browser.open({ url: data.url, windowName: '_self' });
          return { ok: true };
        }
        return { ok: false, error: 'Не вдалося отримати посилання авторизації Google.' };
      }

      const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/alarms` : undefined;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: { prompt: 'select_account' },
        },
      });
      if (error) {
        return { ok: false, error: localizeAuthError(error.message) };
      }
      return { ok: true };
    } catch {
      return { ok: false, error: 'Не вдалося розпочати авторизацію Google.' };
    }
  }, []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut().catch(() => undefined);
    await logoutOneSignalUser();
    setAuthUser(null);
    setAuthToken(null);
    clearPrivateMemory();
  }, [clearPrivateMemory]);

  // Синхронізуємо активні будильники з нативним Android AlarmManager.setAlarmClock
  // (прокидає заблокований екран, відкриває повноекранне вікно будильника і грає системний рингтон)
  useEffect(() => {
    if (!authUser || !Capacitor.isNativePlatform()) return;
    void syncNativeAlarmClock(alarms, settings.vibrationEnabled, settings.alertsEnabled);
  }, [alarms, authUser, settings.alertsEnabled, settings.vibrationEnabled]);

  // Перевірка живих API тривоги та погоди перед спрацюванням будильника
  const evaluateAndTriggerAlarm = useCallback(
    async (alarm: AlarmItem) => {
      void cancelNativeScheduledAlarm(alarm.id);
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
        stopAlarmLoop();
        setRingingAlarm(null);
        const postponedToTime = addMinutesToHHMM(alarm.time, 5);
        setAlarms((prev) =>
          prev.map((item) => (item.id === alarm.id ? { ...item, time: postponedToTime, enabled: true } : item)),
        );
        if (authUser && !alarm.id.startsWith('test-')) {
          void updateUserAlarm(alarm.id, { time: postponedToTime, enabled: true }).catch(() => undefined);
        }
        setSkippedNotice({
          alarm: { ...alarm, time: postponedToTime },
          originalTime: alarm.time,
          postponedToTime,
          reasons: evaluation.reasons,
          oblastName: evaluation.oblastName,
          temperatureLabel: effectiveWeather.temperatureLabel,
          timestamp: formatNowHHMM(new Date()),
        });
        void sendSmartPush({
          kind: 'postponed_silent',
          title: `Будильник ${alarm.time} перенесено на ${postponedToTime} (+5 хв)`,
          body: `${evaluation.reasons.join(' · ')} — ${evaluation.oblastName} (${effectiveWeather.temperatureLabel})`,
          tag: `postpone-${alarm.id}`,
          vibrationEnabled: false,
        });
        return;
      }

      setSkippedNotice(null);
      setRingingAlarm(alarm);

      if (Capacitor.isNativePlatform()) {
        // На Android запускаємо нативний повноекранний будильник + системний рингтон USAGE_ALARM + вібрацію
        void triggerNativeFullScreenAlarm({
          alarmId: alarm.id,
          time: alarm.time,
          label: alarm.label || alarm.locationLabel || currentRegion.name,
          oblast: alarm.oblastNameUa || selectedLocation.oblast,
          conditions: alarm.conditions,
          vibrationEnabled: settings.vibrationEnabled,
        });
        return;
      }

      startAlarmLoop(settings.melody, settings.vibrationEnabled);
      void sendSmartPush({
        kind: 'ring',
        title: `Будильник ${alarm.time} — AlarmAlert`,
        body: `${alarm.locationLabel ?? currentRegion.name} · ${effectiveWeather.temperatureLabel}`,
        tag: `ring-${alarm.id}`,
        melodyName: settings.melody,
        vibrationEnabled: settings.vibrationEnabled,
      });
    },
    [
      alertsSnapshot,
      authUser,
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

  // Реальний планувальник будильників
  useEffect(() => {
    if (typeof window === 'undefined' || !authUser) return undefined;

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
  }, [alarms, authUser, evaluateAndTriggerAlarm, ringingAlarm]);

  const refreshLiveWeather = useCallback(async () => {
    const result = await fetchLiveWeather(selectedLocation.lat, selectedLocation.lon);
    setWeather(result);
  }, [selectedLocation.lat, selectedLocation.lon]);

  const refreshLiveAlerts = useCallback(async () => {
    const snapshot = await fetchLiveUkraineAlerts();
    setAlertsSnapshot(snapshot);
  }, []);

  const refreshRoute = useCallback(
    async (overrideProfile?: TransportProfile) => {
      setIsRouteLoading(true);
      try {
        const result = await fetchCommuteRoute({
          startCoords: [selectedLocation.lon, selectedLocation.lat],
          profile: overrideProfile ?? settings.transportProfile,
          orsApiKey: settings.orsApiKey,
          orsWebhookUrl: settings.orsWebhookUrl,
        });
        setRouteSummary(result);
      } finally {
        setIsRouteLoading(false);
      }
    },
    [selectedLocation.lat, selectedLocation.lon, settings.orsApiKey, settings.orsWebhookUrl, settings.transportProfile],
  );

  useEffect(() => {
    if (!authUser) return undefined;
    let active = true;
    void fetchLiveWeather(selectedLocation.lat, selectedLocation.lon).then((result) => {
      if (active) setWeather(result);
    });
    return () => {
      active = false;
    };
  }, [authUser, selectedLocation.lat, selectedLocation.lon]);

  useEffect(() => {
    if (!authUser) return undefined;
    let active = true;
    const pull = () => {
      void fetchLiveUkraineAlerts().then((snapshot) => {
        if (active) setAlertsSnapshot(snapshot);
      });
    };
    pull();
    const timer = window.setInterval(pull, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [authUser]);

  useEffect(() => {
    if (!authUser || alertsSnapshot.source !== 'Ubilling Live API') return;
    const isNowAlert = lookupOblastAlert(alertsSnapshot.oblastAlerts, selectedLocation.oblast);
    if (prevOblastAlertRef.current === true && !isNowAlert) {
      void sendSmartPush({
        kind: 'alert_lifted',
        title: `Відбій тривоги · ${selectedLocation.oblast}`,
        body: 'Загроза минула — розумні будильники знову активні.',
        tag: `alert-lifted-${selectedLocation.oblast}`,
        melodyName: settings.melody,
        vibrationEnabled: settings.vibrationEnabled,
      });
    }
    prevOblastAlertRef.current = isNowAlert;
  }, [alertsSnapshot, authUser, selectedLocation.oblast, settings.melody, settings.vibrationEnabled]);

  useEffect(() => {
    if (!authUser) return undefined;
    let active = true;
    void fetchCommuteRoute({
      startCoords: [selectedLocation.lon, selectedLocation.lat],
      profile: settings.transportProfile,
      orsApiKey: settings.orsApiKey,
      orsWebhookUrl: settings.orsWebhookUrl,
    }).then((result) => {
      if (active) setRouteSummary(result);
    });
    return () => {
      active = false;
    };
  }, [
    authUser,
    selectedLocation.lat,
    selectedLocation.lon,
    settings.orsApiKey,
    settings.orsWebhookUrl,
    settings.transportProfile,
  ]);

  const toggleAlarm = useCallback(
    (id: string) => {
      const target = alarms.find((a) => a.id === id);
      if (!target) return;
      const nextEnabled = !target.enabled;
      setAlarms((prev) => prev.map((item) => (item.id === id ? { ...item, enabled: nextEnabled } : item)));
      if (authUser) {
        void updateUserAlarm(id, { enabled: nextEnabled }).catch((err) => {
          setDataError(err instanceof Error ? err.message : 'Не вдалося оновити будильник.');
          setAlarms((prev) => prev.map((item) => (item.id === id ? { ...item, enabled: target.enabled } : item)));
        });
      }
    },
    [alarms, authUser],
  );

  const addAlarm = useCallback(
    (time: string, label?: string, conditions?: ConditionKey[]) => {
      if (!authUser) return;
      unlockAudioContext();
      void requestPushPermission().then(setPushPermission);
      const cleanTime = time.trim() || '07:00';
      const chosenConditions = conditions ?? activeConditions;
      const daysLabel = formatDaysLabel(activeDays);
      const locSubtitle = formatLocationSubtitle(selectedLocation);
      const draft: Omit<AlarmItem, 'id'> = {
        time: cleanTime,
        label: label?.trim() || locSubtitle,
        locationLabel: locSubtitle,
        oblastNameUa: selectedLocation.oblast,
        lat: selectedLocation.lat,
        lon: selectedLocation.lon,
        enabled: true,
        conditions: [...chosenConditions],
        days: daysLabel,
      };
      setDataError(null);
      void insertUserAlarm(authUser.id, draft)
        .then((created) => {
          setAlarms((prev) => [created, ...prev]);
        })
        .catch((err) => {
          setDataError(err instanceof Error ? err.message : 'Не вдалося створити будильник у Supabase.');
        });
    },
    [activeConditions, activeDays, authUser, selectedLocation],
  );

  const updateAlarm = useCallback(
    async (
      id: string,
      patch: Partial<Pick<AlarmItem, 'time' | 'label' | 'days' | 'conditions' | 'enabled'>>,
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!authUser) return { ok: false, error: 'Увійдіть в акаунт.' };
      try {
        const updated = await updateUserAlarm(id, patch);
        setAlarms((prev) => prev.map((item) => (item.id === id ? updated : item)));
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Помилка оновлення в Supabase.';
        setDataError(msg);
        return { ok: false, error: msg };
      }
    },
    [authUser],
  );

  const replaceAlarmInMemory = useCallback((fresh: AlarmItem) => {
    setAlarms((prev) => prev.map((item) => (item.id === fresh.id ? fresh : item)));
  }, []);

  const deleteAlarm = useCallback(
    async (id: string) => {
      const backup = alarms;
      setAlarms((prev) => prev.filter((item) => item.id !== id));
      if (!authUser) return;
      try {
        await deleteUserAlarm(id);
      } catch (err) {
        setAlarms(backup);
        setDataError(err instanceof Error ? err.message : 'Не вдалося видалити будильник із Supabase.');
      }
    },
    [alarms, authUser],
  );

  const dismissRingingAlarm = useCallback(() => {
    stopAlarmLoop();
    void stopNativeFullScreenAlarm();
    setRingingAlarm(null);
  }, []);

  const dismissSkippedNotice = useCallback(() => {
    setSkippedNotice(null);
  }, []);

  const snoozeRingingAlarm = useCallback(
    (minutes = 5) => {
      stopAlarmLoop();
      void stopNativeFullScreenAlarm();
      if (!authUser) {
        setRingingAlarm(null);
        return;
      }
      const target = new Date(Date.now() + minutes * 60_000);
      const snoozeTime = formatNowHHMM(target);
      const locSubtitle = ringingAlarm?.locationLabel || formatLocationSubtitle(selectedLocation);
      const conds = ringingAlarm?.conditions ?? ['alert'];
      void insertUserAlarm(authUser.id, {
        time: snoozeTime,
        label: `Відкладено (+${minutes} хв)`,
        locationLabel: locSubtitle,
        oblastNameUa: ringingAlarm?.oblastNameUa ?? selectedLocation.oblast,
        lat: ringingAlarm?.lat ?? selectedLocation.lat,
        lon: ringingAlarm?.lon ?? selectedLocation.lon,
        enabled: true,
        conditions: [...conds],
        days: `Відкладено (+${minutes} хв)`,
      })
        .then((created) => setAlarms((prev) => [created, ...prev]))
        .catch(() => undefined);
      setRingingAlarm(null);
    },
    [authUser, ringingAlarm, selectedLocation],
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
      return [WEEK_DAYS[nextIdx]];
    });
  }, []);

  const toggleCondition = useCallback((condition: ConditionKey) => {
    setActiveConditions((prev) =>
      prev.includes(condition) ? prev.filter((item) => item !== condition) : [...prev, condition],
    );
  }, []);

  const resetConditions = useCallback(() => {
    setActiveConditions([]);
  }, []);

  const applySmartAlarm = useCallback(
    (chip: SmartAlarmChip) => {
      if (!authUser) return;
      const locSubtitle = formatLocationSubtitle(selectedLocation);
      void insertUserAlarm(authUser.id, {
        time: chip.time,
        label: 'Створено ШІ-помічником',
        locationLabel: locSubtitle,
        oblastNameUa: selectedLocation.oblast,
        lat: selectedLocation.lat,
        lon: selectedLocation.lon,
        enabled: true,
        conditions: [...chip.conditions],
        days: chip.days,
      })
        .then((created) => setAlarms((prev) => [created, ...prev]))
        .catch((err) => setDataError(err instanceof Error ? err.message : 'Помилка збереження будильника.'));
    },
    [authUser, selectedLocation],
  );

  const sendBotPrompt = useCallback(
    async (rawText: string): Promise<{ ok: boolean; error?: string }> => {
      if (!authUser) {
        return { ok: false, error: 'Увійдіть в акаунт Supabase, щоб користуватися ШІ-помічником.' };
      }
      const trimmed = rawText.trim();
      if (!trimmed) {
        return { ok: false, error: 'Введіть повідомлення або запишіть голос для ШІ-помічника.' };
      }

      const nowTime = new Date().toLocaleTimeString('uk-UA', {
        hour: '2-digit',
        minute: '2-digit',
      });
      const historySnapshot = messages.map((m) => ({ sender: m.sender, text: m.text }));
      setIsBotLoading(true);

      const userDraft: Omit<ChatMessage, 'id'> = {
        sender: 'user',
        text: trimmed,
        timestamp: nowTime,
      };
      try {
        const savedUserMsg = await insertUserChatMessage(authUser.id, userDraft);
        setMessages((prev) => [...prev, savedUserMsg]);
      } catch {
        setMessages((prev) => [...prev, { ...userDraft, id: `user-${Date.now()}` }]);
      }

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
          supabaseAccessToken: authToken ?? undefined,
        });

        const botDraft: Omit<ChatMessage, 'id'> = {
          sender: 'bot',
          text: reply.text,
          timestamp: nowTime,
          providerBadge: reply.provider,
          smartAlarmChip: reply.chip,
        };
        try {
          const savedBotMsg = await insertUserChatMessage(authUser.id, botDraft);
          setMessages((prev) => [...prev, savedBotMsg]);
        } catch {
          setMessages((prev) => [...prev, { ...botDraft, id: `bot-${Date.now()}` }]);
        }

        if (reply.action?.type === 'delete') {
          const target = alarms.find((item) => item.time === reply.action?.time);
          if (target) {
            void deleteAlarm(target.id);
          }
        } else if (reply.action?.type === 'toggle') {
          const target = alarms.find((item) => item.time === reply.action?.time);
          if (target) {
            void updateAlarm(target.id, { enabled: reply.action.enabled ?? false });
          }
        } else if (reply.chip) {
          applySmartAlarm(reply.chip);
        }

        return { ok: true };
      } finally {
        setIsBotLoading(false);
      }
    },
    [
      alarms,
      alertsSnapshot.oblastAlerts,
      applySmartAlarm,
      authToken,
      authUser,
      currentRegion.name,
      deleteAlarm,
      messages,
      routeSummary.durationMin,
      selectedLocation.oblast,
      settings.geminiApiKey,
      settings.n8nWebhookUrl,
      updateAlarm,
      weather.temperatureLabel,
      weather.timezone,
    ],
  );

  const addLesson = useCallback((lesson: Omit<LessonItem, 'id'>) => {
    setLessons((prev) => [...prev, { ...lesson, id: `lesson-${Date.now()}` }]);
  }, []);

  const deleteLesson = useCallback((id: string) => {
    setLessons((prev) => prev.filter((l) => l.id !== id));
  }, []);

  const setGridDensity = useCallback((density: GridDensity) => {
    setSettings((prev) => ({ ...prev, gridDensity: density }));
  }, []);

  const setActiveTile = useCallback((tileId: string) => {
    setSettings((prev) => ({ ...prev, activeTileId: tileId }));
  }, []);

  const cycleRegion = useCallback(() => {
    const list = regions.length > 0 ? regions : [DEFAULT_FALLBACK_REGION];
    setSettings((prev) => {
      const nextIdx = (prev.regionIndex + 1) % list.length;
      const nextRegion = list[nextIdx];
      return {
        ...prev,
        regionIndex: nextIdx,
        activeTileId: 'location',
        selectedLocation: {
          displayName: `${nextRegion.name}, ${nextRegion.oblastNameUa}`,
          oblast: nextRegion.oblastNameUa,
          oblastShort: nextRegion.oblastNameUa.replace(/область/i, 'обл.').trim(),
          raion: nextRegion.name,
          raionShort: nextRegion.name,
          settlement: nextRegion.name,
          lat: nextRegion.lat,
          lon: nextRegion.lon,
        },
      };
    });
  }, [regions]);

  const setSelectedLocation = useCallback((location: SelectedLocation) => {
    setSettings((prev) => ({
      ...prev,
      activeTileId: 'location',
      selectedLocation: location,
    }));
  }, []);

  const openMapPickerTab = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (Capacitor.isNativePlatform()) {
      window.location.href = '/map-picker';
      return;
    }
    const url = `${window.location.origin}/map-picker`;
    const popup = window.open(url, '_blank', 'noopener,noreferrer');
    if (!popup) {
      window.location.href = url;
    }
  }, []);

  const locateWithDeviceGps = useCallback(async (): Promise<{ ok: boolean; message: string }> => {
    const pos = await getDevicePosition();
    if (!pos.ok || pos.lat === undefined || pos.lon === undefined) {
      return { ok: false, message: pos.error ?? 'Не вдалося визначити GPS-локацію.' };
    }
    const geo = await reverseGeocodeUa(pos.lat, pos.lon);
    setSelectedLocation(geo);
    const label = formatLocationSubtitle(geo);
    const accText = pos.accuracyMeters ? ` (±${pos.accuracyMeters} м)` : '';
    return { ok: true, message: `GPS оновлено: ${label}${accText}` };
  }, [setSelectedLocation]);

  const toggleSettingFlag = useCallback((key: 'alertsEnabled' | 'weatherEnabled' | 'vibrationEnabled') => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const cycleMelody = useCallback(() => {
    setSettings((prev) => {
      const idx = MELODIES.indexOf(prev.melody);
      return { ...prev, melody: MELODIES[(idx + 1) % MELODIES.length], activeTileId: 'melody' };
    });
  }, []);

  const toggleThemeLabel = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      themeLabel: prev.themeLabel === 'Світла' ? 'Авто' : 'Світла',
      activeTileId: 'theme',
    }));
  }, []);

  const toggleLanguage = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      language: prev.language === 'uk' ? 'en' : 'uk',
      activeTileId: 'theme',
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

  const enablePushNotifications = useCallback(async () => {
    const perm = await requestPushPermission();
    setPushPermission(perm);
    return perm;
  }, []);

  const requestNativePushPermission = useCallback(async () => {
    const res = await requestOneSignalPermission();
    const status = await getOneSignalStatus();
    setOneSignalStatus(status);
    return res;
  }, []);

  const value = useMemo(
    () => ({
      authUser,
      authLoading,
      dataLoading,
      dataError,
      regions,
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
      isAccountModalOpen,
      pushPermission,
      oneSignalStatus,
      setAccountModalOpen,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signOut,
      refreshFromSupabase,
      enablePushNotifications,
      requestNativePushPermission,
      locateWithDeviceGps,
      toggleAlarm,
      addAlarm,
      updateAlarm,
      replaceAlarmInMemory,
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
    }),
    [
      authUser,
      authLoading,
      dataLoading,
      dataError,
      regions,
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
      isAccountModalOpen,
      pushPermission,
      oneSignalStatus,
      signInWithEmail,
      signUpWithEmail,
      signInWithGoogle,
      signOut,
      refreshFromSupabase,
      enablePushNotifications,
      requestNativePushPermission,
      locateWithDeviceGps,
      toggleAlarm,
      addAlarm,
      updateAlarm,
      replaceAlarmInMemory,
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
    ],
  );

  return <AlarmStoreContext.Provider value={value}>{children}</AlarmStoreContext.Provider>;
};
