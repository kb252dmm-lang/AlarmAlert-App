// MOCK DATA ONLY: локальні тестові дані для сценарію ЛР №4 (без реального API чи сервера).

export type ConditionKey = 'alert' | 'rain' | 'frost';
export type DayCode = 'Пн' | 'Вт' | 'Ср' | 'Чт' | 'Пт';
export type GridDensity = '2x2' | '3x3';

export interface AlarmItem {
  id: string;
  time: string;
  enabled: boolean;
  conditions: ConditionKey[];
  days: string;
}

export interface SmartAlarmChip {
  time: string;
  days: string;
  conditions: ConditionKey[];
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  timestamp: string;
  attachment?: {
    fileName: string;
    subtitle: string;
  };
  voiceBadge?: string;
  smartAlarmChip?: SmartAlarmChip;
}

export interface RegionOption {
  name: string;
  shortSubtitle: string;
  temperature: string;
  hasActiveAlert: boolean;
}

export interface AppSettingsState {
  regionIndex: number;
  alertsEnabled: boolean;
  weatherEnabled: boolean;
  vibrationEnabled: boolean;
  melody: string;
  themeLabel: string;
  gridDensity: GridDensity;
  activeTileId: string;
}

export const WEEK_DAYS: DayCode[] = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт'];

export const MOCK_REGIONS: RegionOption[] = [
  {
    name: 'Житомирський р-н',
    shortSubtitle: 'Область · Р-н',
    temperature: '+1°C',
    hasActiveAlert: true,
  },
  {
    name: 'Київський р-н',
    shortSubtitle: 'Область · Центр',
    temperature: '+3°C',
    hasActiveAlert: false,
  },
  {
    name: 'Львівська ТГ',
    shortSubtitle: 'Громада · Захід',
    temperature: '0°C',
    hasActiveAlert: false,
  },
];

export const MOCK_INITIAL_ALARMS: AlarmItem[] = [
  {
    id: 'alarm-0710',
    time: '07:10',
    enabled: true,
    conditions: ['alert', 'rain'],
    days: 'Пн–Пт',
  },
  {
    id: 'alarm-1530',
    time: '15:30',
    enabled: true,
    conditions: ['alert'],
    days: 'Пн, Ср, Пт',
  },
  {
    id: 'alarm-1825',
    time: '18:25',
    enabled: false,
    conditions: [],
    days: 'Щодня',
  },
];

export const MOCK_INITIAL_MESSAGES: ChatMessage[] = [
  {
    id: 'msg-1',
    sender: 'user',
    text: 'Постав будильник під першу пару',
    timestamp: '07:54',
    attachment: {
      fileName: 'rozklad_foto.jpg',
      subtitle: 'Фото розкладу',
    },
  },
  {
    id: 'msg-2',
    sender: 'bot',
    text: 'Перша пара о 08:30. Поставити будильник на 07:30 по буднях?',
    timestamp: '07:54',
  },
  {
    id: 'msg-3',
    sender: 'user',
    text: 'Так, і не буди при тривозі або дощі',
    timestamp: '07:55',
    voiceBadge: 'Розпізнано з голосу',
  },
  {
    id: 'msg-4',
    sender: 'bot',
    text: 'Готово! Будильник 07:30 (Пн–Пт) активовано для Житомирського р-ну.',
    timestamp: '07:55',
    smartAlarmChip: {
      time: '07:30',
      days: 'Пн–Пт',
      conditions: ['alert', 'rain'],
    },
  },
];

export const MOCK_INITIAL_SETTINGS: AppSettingsState = {
  regionIndex: 0,
  alertsEnabled: true,
  weatherEnabled: true,
  vibrationEnabled: true,
  melody: 'Тихий схід',
  themeLabel: 'Світла',
  gridDensity: '3x3',
  activeTileId: 'location',
};
