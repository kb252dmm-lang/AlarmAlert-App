import React, { useCallback, useMemo, useState } from 'react';

import {
  MOCK_INITIAL_ALARMS,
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
  type SmartAlarmChip,
} from '../data/mockAlarmData';

import { AlarmStoreContext } from './useAlarmStore';

const TIME_PATTERN = /\b([01]?\d|2[0-3]):([0-5]\d)\b/;

export const AlarmStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [alarms, setAlarms] = useState<AlarmItem[]>(MOCK_INITIAL_ALARMS);
  const [activeDays, setActiveDays] = useState<DayCode[]>(['Пн', 'Ср', 'Чт', 'Пт']);
  const [activeConditions, setActiveConditions] = useState<ConditionKey[]>(['alert', 'rain']);
  const [messages, setMessages] = useState<ChatMessage[]>(MOCK_INITIAL_MESSAGES);
  const [settings, setSettings] = useState<AppSettingsState>(MOCK_INITIAL_SETTINGS);

  const currentRegion = MOCK_REGIONS[settings.regionIndex] ?? MOCK_REGIONS[0];

  const toggleAlarm = useCallback((id: string) => {
    setAlarms((prev) => prev.map((item) => (item.id === id ? { ...item, enabled: !item.enabled } : item)));
  }, []);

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

  const applySmartAlarm = useCallback((chip: SmartAlarmChip) => {
    setAlarms((prev) => {
      const existing = prev.find((item) => item.time === chip.time);
      if (existing) {
        return prev.map((item) =>
          item.time === chip.time ? { ...item, enabled: true, conditions: chip.conditions, days: chip.days } : item,
        );
      }
      return [
        {
          id: `alarm-${chip.time.replace(':', '')}`,
          time: chip.time,
          enabled: true,
          conditions: chip.conditions,
          days: chip.days,
        },
        ...prev,
      ];
    });
  }, []);

  const sendBotPrompt = useCallback(
    (rawText: string): { ok: boolean; error?: string } => {
      const trimmed = rawText.trim();
      if (!trimmed) {
        return {
          ok: false,
          error: 'Введіть команду для ШІ-помічника (наприклад: «Постав будильник на 08:00»).',
        };
      }
      if (trimmed.length < 3) {
        return {
          ok: false,
          error: 'Команда занадто коротка. Вкажіть час або дію для будильника.',
        };
      }

      const timeMatch = trimmed.match(TIME_PATTERN);
      const parsedTime = timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` : '07:30';

      const nextConditions: ConditionKey[] = [];
      const lower = trimmed.toLowerCase();
      if (lower.includes('триво') || !lower.includes('без')) {
        nextConditions.push('alert');
      }
      if (lower.includes('дощ') || lower.includes('погод')) {
        nextConditions.push('rain');
      }
      if (lower.includes('мороз')) {
        nextConditions.push('frost');
      }
      if (nextConditions.length === 0) {
        nextConditions.push('alert');
      }

      const chip: SmartAlarmChip = {
        time: parsedTime,
        days: 'Пн–Пт',
        conditions: nextConditions,
      };

      const userMsg: ChatMessage = {
        id: `user-${Date.now()}`,
        sender: 'user',
        text: trimmed,
        timestamp: '07:56',
      };

      const botMsg: ChatMessage = {
        id: `bot-${Date.now() + 1}`,
        sender: 'bot',
        text: `Готово! Будильник ${parsedTime} (Пн–Пт) підготовлено для ${currentRegion.name}. Натисніть картку нижче, щоб застосувати.`,
        timestamp: '07:56',
        smartAlarmChip: chip,
      };

      setMessages((prev) => [...prev, userMsg, botMsg]);
      applySmartAlarm(chip);
      return { ok: true };
    },
    [applySmartAlarm, currentRegion.name],
  );

  const setGridDensity = useCallback((gridDensity: GridDensity) => {
    setSettings((prev) => ({ ...prev, gridDensity }));
  }, []);

  const setActiveTile = useCallback((activeTileId: string) => {
    setSettings((prev) => ({ ...prev, activeTileId }));
  }, []);

  const cycleRegion = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      activeTileId: 'location',
      regionIndex: (prev.regionIndex + 1) % MOCK_REGIONS.length,
    }));
  }, []);

  const toggleSettingFlag = useCallback((key: 'alertsEnabled' | 'weatherEnabled' | 'vibrationEnabled') => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const cycleMelody = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      activeTileId: 'melody',
      melody: prev.melody === 'Тихий схід' ? 'М’який дзвін' : 'Тихий схід',
    }));
  }, []);

  const toggleThemeLabel = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      activeTileId: 'theme',
      themeLabel: prev.themeLabel === 'Світла' ? 'Контраст' : 'Світла',
    }));
  }, []);

  const value = useMemo(
    () => ({
      alarms,
      activeDays,
      activeConditions,
      messages,
      settings,
      currentRegion,
      toggleAlarm,
      toggleDay,
      shiftActiveDay,
      toggleCondition,
      resetConditions,
      applySmartAlarm,
      sendBotPrompt,
      setGridDensity,
      setActiveTile,
      cycleRegion,
      toggleSettingFlag,
      cycleMelody,
      toggleThemeLabel,
    }),
    [
      alarms,
      activeDays,
      activeConditions,
      messages,
      settings,
      currentRegion,
      toggleAlarm,
      toggleDay,
      shiftActiveDay,
      toggleCondition,
      resetConditions,
      applySmartAlarm,
      sendBotPrompt,
      setGridDensity,
      setActiveTile,
      cycleRegion,
      toggleSettingFlag,
      cycleMelody,
      toggleThemeLabel,
    ],
  );

  return <AlarmStoreContext.Provider value={value}>{children}</AlarmStoreContext.Provider>;
};
