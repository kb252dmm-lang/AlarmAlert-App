// Стартові дані та структури проєкту AlarmAlert (персистенція через localStorage)

import { DEFAULT_SELECTED_LOCATION, type SelectedLocation } from '../services/geocodingApi';
import type { TransportProfile } from '../services/routeApi';

export type ConditionKey = 'alert' | 'rain' | 'frost';
export type DayCode = 'Пн' | 'Вт' | 'Ср' | 'Чт' | 'Пт' | 'Сб' | 'Нд';
export type GridDensity = '2x2' | '3x3';
export type AppLanguage = 'uk' | 'en';

export interface AlarmItem {
  id: string;
  time: string;
  label?: string;
  locationLabel?: string;
  oblastNameUa?: string;
  lat?: number;
  lon?: number;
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
  providerBadge?: string;
  attachment?: {
    fileName: string;
    subtitle: string;
  };
  voiceBadge?: string;
  smartAlarmChip?: SmartAlarmChip;
}

export interface LessonItem {
  id: string;
  weekNumber: 1 | 2;
  day: DayCode;
  pairNumber: number;
  startTime: string;
  endTime: string;
  subject: string;
  lessonType: 'Лекція' | 'Лабораторна' | 'Практика';
  room: string;
}

export interface RegionOption {
  name: string;
  nameEn: string;
  oblastNameUa: string;
  shortSubtitle: string;
  temperature: string;
  hasActiveAlert: boolean;
  lat: number;
  lon: number;
  startLonLat: [number, number];
}

export interface AppSettingsState {
  regionIndex: number;
  selectedLocation: SelectedLocation;
  alertsEnabled: boolean;
  weatherEnabled: boolean;
  vibrationEnabled: boolean;
  melody: string;
  themeLabel: string;
  gridDensity: GridDensity;
  activeTileId: string;
  language: AppLanguage;
  transportProfile: TransportProfile;
  orsApiKey: string;
  orsWebhookUrl: string;
  geminiApiKey: string;
  voiceApiKey: string;
  n8nWebhookUrl: string;
}

export const WEEK_DAYS: DayCode[] = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

export const MOCK_REGIONS: RegionOption[] = [
  {
    name: 'Житомирський р-н',
    nameEn: 'Zhytomyr District',
    oblastNameUa: 'Житомирська область',
    shortSubtitle: 'Житомирська обл. · Житомирський р-н',
    temperature: '+1°C',
    hasActiveAlert: true,
    lat: 50.2547,
    lon: 28.6587,
    startLonLat: [28.6587, 50.2547],
  },
  {
    name: 'Київський р-н',
    nameEn: 'Kyiv Region',
    oblastNameUa: 'Київська область',
    shortSubtitle: 'Київська обл. · Бучанський р-н',
    temperature: '+3°C',
    hasActiveAlert: false,
    lat: 50.4501,
    lon: 30.5234,
    startLonLat: [30.5234, 50.4501],
  },
  {
    name: 'Львівська ТГ',
    nameEn: 'Lviv Community',
    oblastNameUa: 'Львівська область',
    shortSubtitle: 'Львівська обл. · Львівський р-н',
    temperature: '0°C',
    hasActiveAlert: false,
    lat: 49.8397,
    lon: 24.0297,
    startLonLat: [24.0297, 49.8397],
  },
  {
    name: 'Вінницька обл.',
    nameEn: 'Vinnytsia Region',
    oblastNameUa: 'Вінницька область',
    shortSubtitle: 'Вінницька обл. · Вінницький р-н',
    temperature: '+2°C',
    hasActiveAlert: false,
    lat: 49.2331,
    lon: 28.4682,
    startLonLat: [28.4682, 49.2331],
  },
];

export const MOCK_INITIAL_ALARMS: AlarmItem[] = [
  {
    id: 'alarm-0710',
    time: '07:10',
    label: 'Пара 1 · Мобільна розробка',
    locationLabel: 'Житомирська обл. · Житомирський р-н',
    oblastNameUa: 'Житомирська область',
    lat: 50.2547,
    lon: 28.6587,
    enabled: true,
    conditions: ['alert', 'rain'],
    days: 'Пн–Пт',
  },
  {
    id: 'alarm-1530',
    time: '15:30',
    label: 'Пара 2 · Компʼютерні мережі',
    locationLabel: 'Житомирська обл. · Житомирський р-н',
    oblastNameUa: 'Житомирська область',
    lat: 50.2547,
    lon: 28.6587,
    enabled: true,
    conditions: ['alert'],
    days: 'Пн, Ср, Пт',
  },
  {
    id: 'alarm-1825',
    time: '18:25',
    label: 'Самостійна робота',
    locationLabel: 'Житомирська обл. · Житомирський р-н',
    oblastNameUa: 'Житомирська область',
    lat: 50.2547,
    lon: 28.6587,
    enabled: false,
    conditions: [],
    days: 'Щодня',
  },
];

export const MOCK_INITIAL_LESSONS: LessonItem[] = [
  {
    id: 'les-1',
    weekNumber: 1,
    day: 'Пн',
    pairNumber: 1,
    startTime: '08:30',
    endTime: '10:05',
    subject: 'Розробка мобільних застосунків',
    lessonType: 'Лабораторна',
    room: 'Лаб. 214',
  },
];

export const MOCK_INITIAL_MESSAGES: ChatMessage[] = [];

export const MOCK_INITIAL_SETTINGS: AppSettingsState = {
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
