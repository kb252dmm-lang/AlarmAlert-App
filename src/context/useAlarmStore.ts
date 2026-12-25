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
import type { OneSignalStatus } from '../services/oneSignalService';
import type { PushPermissionState } from '../services/pushService';
import type { RouteSummary } from '../services/routeApi';
import type { WeatherResult } from '../services/weatherApi';

export interface AuthUserInfo {
  id: string;
  email: string | null;
}

export interface AlarmStoreContextValue {
  authUser: AuthUserInfo | null;
  authLoading: boolean;
  dataLoading: boolean;
  dataError: string | null;
  regions: RegionOption[];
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
  isAccountModalOpen: boolean;
  pushPermission: PushPermissionState;
  oneSignalStatus: OneSignalStatus;
  setAccountModalOpen: (open: boolean) => void;
  signInWithEmail: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  signUpWithEmail: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; needsEmailConfirmation?: boolean; error?: string }>;
  signInWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refreshFromSupabase: () => Promise<void>;
  enablePushNotifications: () => Promise<PushPermissionState>;
  requestNativePushPermission: () => Promise<{ granted: boolean; subscriptionId: string | null; error?: string }>;
  locateWithDeviceGps: () => Promise<{ ok: boolean; message: string }>;
  toggleAlarm: (id: string) => void;
  addAlarm: (time: string, label?: string, conditions?: ConditionKey[]) => void;
  updateAlarm: (
    id: string,
    patch: Partial<Pick<AlarmItem, 'time' | 'label' | 'days' | 'conditions' | 'enabled'>>,
  ) => Promise<{ ok: boolean; error?: string }>;
  replaceAlarmInMemory: (fresh: AlarmItem) => void;
  deleteAlarm: (id: string) => Promise<void>;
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
  refreshRoute: (overrideProfile?: AppSettingsState['transportProfile']) => Promise<void>;
}

export const AlarmStoreContext = createContext<AlarmStoreContextValue | undefined>(undefined);

export function useAlarmStore(): AlarmStoreContextValue {
  const ctx = useContext(AlarmStoreContext);
  if (!ctx) {
    throw new Error('useAlarmStore must be used inside AlarmStoreProvider');
  }
  return ctx;
}
