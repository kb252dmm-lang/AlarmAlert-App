import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';

import App from './App';
import AccessKeyModal from './components/AccessKeyModal';
import AlarmRingingOverlay from './components/AlarmRingingOverlay';
import { AlarmStoreProvider } from './context/AlarmStoreContext';
import AiBotPage from './pages/AiBotPage';
import AlarmsPage from './pages/AlarmsPage';
import AlertsMapPage from './pages/AlertsMapPage';
import MapPickerPage from './pages/MapPickerPage';
import SchedulePage from './pages/SchedulePage';
import SettingsPage from './pages/SettingsPage';
import { askAiAssistant } from './services/aiBotApi';
import { addMinutesToHHMM, evaluateAlarmConditions } from './services/alarmEvaluator';
import { isPushSilentByKind } from './services/pushService';
import { hashAccessKey, normalizeAccessKey } from './services/supabaseSync';
import { CHEAP_VOICE_MODEL, resolveVoiceApiKey } from './services/voiceApi';

describe('AlarmAlert App', () => {
  it('renders App shell without crashing', () => {
    const { container } = render(<App />);
    expect(container).toBeTruthy();
  });

  it('allows selecting 07:43 on the clickable dial and instantly adding an alarm without a modal', () => {
    render(
      <AlarmStoreProvider>
        <AlarmsPage />
      </AlarmStoreProvider>,
    );
    expect(screen.getByTestId('alarms-page')).toBeInTheDocument();
    expect(screen.getByTestId('dial-selected-time')).toHaveTextContent('06:23');

    fireEvent.click(screen.getByTestId('dial-hour-7'));
    fireEvent.click(screen.getByTestId('dial-minute-43'));
    expect(screen.getByTestId('dial-selected-time')).toHaveTextContent('07:43');

    // Гортаємо стрілкою › до Сб та Нд і обираємо Сб
    fireEvent.click(screen.getByTestId('days-next-btn'));
    expect(screen.getByTestId('day-pill-Сб')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('days-next-btn'));
    expect(screen.getByTestId('day-pill-Нд')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('day-pill-Сб'));
    fireEvent.click(screen.getByTestId('days-prev-btn'));
    fireEvent.click(screen.getByTestId('days-prev-btn'));
    expect(screen.getByTestId('day-pill-Пн')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('condition-frost'));
    fireEvent.click(screen.getByTestId('add-alarm-fab'));

    const createdRow = screen.getByTestId('alarm-row-07:43');
    expect(createdRow).toBeInTheDocument();
    expect(createdRow).toHaveTextContent('Житомирська обл. · Житомирський р-н');
    expect(createdRow).toHaveTextContent('Сб');
    expect(createdRow.querySelector('[data-condition="frost"]')).toBeInTheDocument();
  });

  it('hosts https://alerts.in.ua/ and /schedule/group/list rozklad directly', () => {
    render(
      <AlarmStoreProvider>
        <AlertsMapPage />
        <SchedulePage />
      </AlarmStoreProvider>,
    );
    expect(screen.getByTestId('alerts-iframe')).toHaveAttribute('src', 'https://alerts.in.ua/');
    expect(screen.getByTestId('schedule-iframe')).toHaveAttribute('src', '/schedule/group/list');
  });

  it('hides push card in SettingsPage, locks AiBotPage without an active key, and disables self-key creation', () => {
    render(
      <AlarmStoreProvider>
        <SettingsPage />
        <AiBotPage />
        <MapPickerPage />
        <AccessKeyModal />
      </AlarmStoreProvider>,
    );
    expect(screen.getByTestId('tile-location')).toHaveTextContent('Житомирська обл. · Житомирський р-н');
    expect(screen.getByTestId('tile-cloud-key')).toBeInTheDocument();
    expect(screen.getByTestId('tile-bot')).toHaveTextContent('Потрібен ключ');
    expect(screen.queryByTestId('push-controls-card')).not.toBeInTheDocument();
    expect(screen.queryByText(/скинути/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('ai-bot-locked')).toBeInTheDocument();
    expect(screen.getByTestId('bot-input')).toBeDisabled();
    expect(screen.getByTestId('bot-voice-btn')).toBeDisabled();
    expect(screen.getByTestId('bot-send-btn')).toBeDisabled();
    expect(screen.queryByTestId('generate-key-btn')).not.toBeInTheDocument();
    expect(screen.queryByText(/API \/ Вебхук/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Claude Haiku/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Запит під маршрут/i)).not.toBeInTheDocument();
    expect(screen.getByTestId('map-picker-page')).toBeInTheDocument();
  });

  it('does not create spurious alarms for casual chat and resolves gpt-4o-mini-transcribe voice key', async () => {
    const chatReply = await askAiAssistant({
      prompt: 'привет ти меня понимаешь?',
      history: [],
      regionName: 'Київ · Подільський р-н',
      temperatureLabel: '-1°C',
      isAlertActive: false,
      routeMinutes: 15,
      alarms: [],
    });
    expect(chatReply.action).toBeUndefined();
    expect(chatReply.chip).toBeUndefined();

    const alarmReply = await askAiAssistant({
      prompt: 'наведи будильник на 08:15 якщо дощ',
      history: [],
      regionName: 'Київ · Подільський р-н',
      temperatureLabel: '-1°C',
      isAlertActive: false,
      routeMinutes: 15,
      alarms: [],
    });
    expect(alarmReply.action?.type).toBe('add');
    expect(alarmReply.action?.time).toBe('08:15');
    expect(CHEAP_VOICE_MODEL).toBe('gpt-4o-mini-transcribe');
    expect(resolveVoiceApiKey('', 'sk-or-v1-test')).toBe('sk-or-v1-test');
    expect(resolveVoiceApiKey('', 'sk-proj-test')).toBe('sk-proj-test');
    expect(resolveVoiceApiKey('', 'sk-ant-test')).toBe('');
  });

  it('triggers ringing overlay when clear and suppresses alarm during Donetsk alert or frost <= -5C', async () => {
    const donetskBlocked = evaluateAlarmConditions({
      alarm: {
        id: 'a1',
        time: '19:42',
        locationLabel: 'Донецька обл. · Донецький р-н',
        oblastNameUa: 'Донецька область',
        enabled: true,
        conditions: ['alert'],
        days: 'Пт',
      },
      alertsSnapshot: {
        oblastAlerts: { 'Донецька область': true, 'Житомирська область': false },
        source: 'Ubilling Live API',
        updatedAt: '19:42:00',
      },
      weather: {
        temperatureC: 0,
        temperatureLabel: '0°C',
        isRaining: false,
        isFreezing: false,
        timezone: 'Europe/Kyiv',
        source: 'Open-Meteo Live',
        updatedAt: '19:42',
      },
      fallbackOblast: 'Донецька область',
      alertsEnabled: true,
      weatherEnabled: true,
    });
    expect(donetskBlocked.shouldRing).toBe(false);
    expect(donetskBlocked.reasons[0]).toContain('Донецька область');
    expect(addMinutesToHHMM('19:51', 5)).toBe('19:56');

    const relativeAlarm = await askAiAssistant({
      prompt: 'постав будильник через дві хвилини',
      history: [],
      regionName: 'Донецька обл. · Донецький р-н',
      currentDateTime: '27.11.2026 (пʼятниця), 19:51:00 [Europe/Kyiv]',
      currentTimeHHMM: '19:51',
      temperatureLabel: '-1°C',
      isAlertActive: true,
      routeMinutes: 15,
      alarms: [],
    });
    expect(relativeAlarm.action?.type).toBe('add');
    expect(relativeAlarm.action?.time).toBe('19:53');

    const frostBlocked = evaluateAlarmConditions({
      alarm: {
        id: 'a2',
        time: '07:00',
        locationLabel: 'Житомирська обл. · Житомирський р-н',
        oblastNameUa: 'Житомирська область',
        enabled: true,
        conditions: ['frost'],
        days: 'Пн–Пт',
      },
      alertsSnapshot: {
        oblastAlerts: { 'Житомирська область': false },
        source: 'Ubilling Live API',
        updatedAt: '07:00:00',
      },
      weather: {
        temperatureC: -8,
        temperatureLabel: '-8°C',
        isRaining: false,
        isFreezing: true,
        timezone: 'Europe/Kyiv',
        source: 'Open-Meteo Live',
        updatedAt: '07:00',
      },
      fallbackOblast: 'Житомирська область',
      alertsEnabled: true,
      weatherEnabled: true,
    });
    expect(frostBlocked.shouldRing).toBe(false);

    render(
      <AlarmStoreProvider>
        <AlarmsPage />
        <AlarmRingingOverlay />
      </AlarmStoreProvider>,
    );
    fireEvent.click(screen.getByTestId('test-ring-07:10'));
    await waitFor(() => {
      expect(screen.getByTestId('alarm-ringing-overlay')).toBeInTheDocument();
    });
    expect(screen.getByTestId('ringing-alarm-time')).toHaveTextContent('07:10');

    fireEvent.click(screen.getByTestId('dismiss-alarm-btn'));
    expect(screen.queryByTestId('alarm-ringing-overlay')).not.toBeInTheDocument();
  });

  it('normalizes and hashes Access Keys and enforces smart push sound vs silent policy', async () => {
    expect(normalizeAccessKey('  aa-7k9p 3m2x! ')).toBe('AA-7K9P3M2X');

    const hashA = await hashAccessKey('aa-test-1234');
    const hashB = await hashAccessKey('AA-TEST-1234');
    const hashOther = await hashAccessKey('AA-DIFF-9999');
    expect(hashA).toMatch(/^[a-f0-9]{64}$/);
    expect(hashA).toBe(hashB);
    expect(hashA).not.toBe(hashOther);

    expect(isPushSilentByKind('postponed_silent')).toBe(true);
    expect(isPushSilentByKind('info_silent')).toBe(true);
    expect(isPushSilentByKind('ring')).toBe(false);
    expect(isPushSilentByKind('alert_lifted')).toBe(false);
  });
});
