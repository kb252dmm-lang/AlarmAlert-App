import { createContext, useContext } from 'react';

import type {
  AlarmItem,
  AppSettingsState,
  ChatMessage,
  ConditionKey,
  DayCode,
  GridDensity,
  LessonItem,
  RegionOption,
  SmartAlarmChip,
} from '../data/mockAlarmData';
import type { SkippedAlarmNotice } from '../services/alarmEvaluator';
import type { AlertsSnapshot } from '../services/alertsApi';
import type { SelectedLocation } from '../services/geocodingApi';
import type { PushPermissionState } from '../services/pushService';
import type { RouteSummary, TransportProfile } from '../services/routeApi';
import type { CloudPushEvent } from '../services/supabaseSync';
import type { WeatherResult } from '../services/weatherApi';

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'error';

export interface AlarmStoreValue {
  alarms: AlarmItem[];
  activeDays: DayCode[];
  activeConditions: ConditionKey[];
  messages: ChatMessage[];
  lessons: LessonItem[];
  settings: AppSettingsState;
  currentRegion: RegionOption;
  selectedLocation: SelectedLocation;
  weather: WeatherResult;
  alertsSnapshot: AlertsSnapshot;
  routeSummary: RouteSummary;
  ringingAlarm: AlarmItem | null;
  skippedNotice: SkippedAlarmNotice | null;
  isBotLoading: boolean;
  isRouteLoading: boolean;
  accessKey: string | null;
  accessKeyExpiresAt: string | null;
  cloudSyncStatus: CloudSyncStatus;
  lastCloudSyncAt: string | null;
  cloudPushEvents: CloudPushEvent[];
  isAuthModalOpen: boolean;
  pushPermission: PushPermissionState;
  setAuthModalOpen: (open: boolean) => void;
  connectAccessKey: (rawKey: string) => Promise<{ ok: boolean; mode?: 'loaded' | 'created'; error?: string }>;
  generateAndConnectAccessKey: () => Promise<{ ok: boolean; key?: string; error?: string }>;
  syncCloudNow: () => Promise<boolean>;
  disconnectAccessKey: () => void;
  enablePushNotifications: () => Promise<PushPermissionState>;
  sendTestPush: (mode: 'loud' | 'silent') => Promise<{ delivered: boolean; silent: boolean }>;
  toggleAlarm: (id: string) => void;
  addAlarm: (time: string, label?: string, conditions?: ConditionKey[]) => void;
  deleteAlarm: (id: string) => void;
  dismissRingingAlarm: () => void;
  dismissSkippedNotice: () => void;
  snoozeRingingAlarm: (minutes?: number) => void;
  triggerTestAlarm: (alarm?: AlarmItem) => Promise<void>;
  toggleDay: (day: DayCode) => void;
  shiftActiveDay: (direction: -1 | 1) => void;
  toggleCondition: (condition: ConditionKey) => void;
  resetConditions: () => void;
  applySmartAlarm: (chip: SmartAlarmChip) => void;
  sendBotPrompt: (rawText: string) => Promise<{ ok: boolean; error?: string }>;
  addLesson: (lesson: Omit<LessonItem, 'id'>) => void;
  deleteLesson: (id: string) => void;
  setGridDensity: (density: GridDensity) => void;
  setActiveTile: (tileId: string) => void;
  cycleRegion: () => void;
  setSelectedLocation: (location: SelectedLocation) => void;
  openMapPickerTab: () => void;
  toggleSettingFlag: (key: 'alertsEnabled' | 'weatherEnabled' | 'vibrationEnabled') => void;
  cycleMelody: () => void;
  toggleThemeLabel: () => void;
  toggleLanguage: () => void;
  updateApiConfig: (
    patch: Partial<
      Pick<
        AppSettingsState,
        'orsApiKey' | 'orsWebhookUrl' | 'geminiApiKey' | 'voiceApiKey' | 'n8nWebhookUrl' | 'transportProfile'
      >
    >,
  ) => void;
  refreshLiveWeather: () => Promise<void>;
  refreshLiveAlerts: () => Promise<void>;
  refreshRoute: (profileOverride?: TransportProfile, keyOverride?: string, webhookOverride?: string) => Promise<void>;
  resetAllLocalData: () => void;
}

export const AlarmStoreContext = createContext<AlarmStoreValue | null>(null);

export function useAlarmStore(): AlarmStoreValue {
  const ctx = useContext(AlarmStoreContext);
  if (!ctx) {
    throw new Error('useAlarmStore must be used inside AlarmStoreProvider');
  }
  return ctx;
}
