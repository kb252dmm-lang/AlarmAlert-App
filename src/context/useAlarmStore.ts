import { createContext, useContext } from 'react';

import type {
  AlarmItem,
  AppSettingsState,
  ChatMessage,
  ConditionKey,
  DayCode,
  GridDensity,
  RegionOption,
  SmartAlarmChip,
} from '../data/mockAlarmData';

export interface AlarmStoreValue {
  alarms: AlarmItem[];
  activeDays: DayCode[];
  activeConditions: ConditionKey[];
  messages: ChatMessage[];
  settings: AppSettingsState;
  currentRegion: RegionOption;
  toggleAlarm: (id: string) => void;
  toggleDay: (day: DayCode) => void;
  shiftActiveDay: (direction: -1 | 1) => void;
  toggleCondition: (condition: ConditionKey) => void;
  resetConditions: () => void;
  applySmartAlarm: (chip: SmartAlarmChip) => void;
  sendBotPrompt: (rawText: string) => { ok: boolean; error?: string };
  setGridDensity: (density: GridDensity) => void;
  setActiveTile: (tileId: string) => void;
  cycleRegion: () => void;
  toggleSettingFlag: (key: 'alertsEnabled' | 'weatherEnabled' | 'vibrationEnabled') => void;
  cycleMelody: () => void;
  toggleThemeLabel: () => void;
}

export const AlarmStoreContext = createContext<AlarmStoreValue | null>(null);

export function useAlarmStore(): AlarmStoreValue {
  const ctx = useContext(AlarmStoreContext);
  if (!ctx) {
    throw new Error('useAlarmStore must be used inside AlarmStoreProvider');
  }
  return ctx;
}
