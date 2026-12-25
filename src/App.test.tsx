import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import App from './App';
import AlarmRingingOverlay from './components/AlarmRingingOverlay';
import { AlarmStoreProvider } from './context/AlarmStoreContext';
import AiBotPage from './pages/AiBotPage';
import AlarmsPage from './pages/AlarmsPage';
import AlertsMapPage from './pages/AlertsMapPage';
import AuthPage from './pages/AuthPage';
import MapPickerPage from './pages/MapPickerPage';
import SchedulePage from './pages/SchedulePage';
import SettingsPage from './pages/SettingsPage';
import { askAiAssistant } from './services/aiBotApi';
import { addMinutesToHHMM, evaluateAlarmConditions } from './services/alarmEvaluator';
import { isPushSilentByKind } from './services/pushService';
import { CHEAP_VOICE_MODEL, resolveVoiceApiKey } from './services/voiceApi';

const mockState = vi.hoisted(() => ({
  authenticated: true,
  alarms: [
    {
      id: '11111111-1111-1111-1111-111111111111',
      time: '07:10',
      label: 'Житомирська обл. · Житомирський р-н',
      locationLabel: 'Житомирська обл. · Житомирський р-н',
      oblastNameUa: 'Житомирська область',
      lat: 50.2547,
      lon: 28.6587,
      enabled: true,
      conditions: ['alert', 'rain'] as ('alert' | 'rain' | 'frost')[],
      days: 'Пн–Пт',
    },
  ],
}));

vi.mock('./services/supabaseClient', () => ({
  SUPABASE_URL: 'https://ljpwhvbczlyqzhfqsgww.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  isSupabaseConfigured: true,
  supabase: {
    auth: {
      getSession: vi.fn(async () => ({
        data: {
          session: mockState.authenticated
            ? {
                access_token: 'test-jwt-token',
                user: { id: 'user-a-uuid', email: 'student.a@example.com' },
              }
            : null,
        },
        error: null,
      })),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signInWithPassword: vi.fn(async () => ({ data: {}, error: null })),
      signUp: vi.fn(async () => ({ data: { session: null }, error: null })),
      signInWithOAuth: vi.fn(async () => ({ data: {}, error: null })),
      signOut: vi.fn(async () => ({ error: null })),
    },
  },
}));

vi.mock('./services/supabaseData', () => ({
  fetchSharedRegions: vi.fn(async () => [
    {
      name: 'Житомирський р-н',
      nameEn: 'Zhytomyr District',
      oblastNameUa: 'Житомирська область',
      shortSubtitle: 'Житомирська обл. · Житомирський р-н',
      temperature: '—',
      hasActiveAlert: false,
      lat: 50.2547,
      lon: 28.6587,
      startLonLat: [28.6587, 50.2547],
    },
  ]),
  fetchUserAlarms: vi.fn(async () => [...mockState.alarms]),
  fetchAlarmById: vi.fn(async (id: string) => mockState.alarms.find((a) => a.id === id) ?? null),
  insertUserAlarm: vi.fn(async (_userId: string, alarm: Record<string, unknown>) => ({
    id: `db-${Date.now()}`,
    ...alarm,
  })),
  updateUserAlarm: vi.fn(async (id: string, patch: Record<string, unknown>) => ({
    ...(mockState.alarms.find((a) => a.id === id) ?? mockState.alarms[0]),
    ...patch,
  })),
  deleteUserAlarm: vi.fn(async () => undefined),
  fetchUserSettings: vi.fn(async () => null),
  upsertUserSettings: vi.fn(async () => undefined),
  fetchUserChatMessages: vi.fn(async () => []),
  insertUserChatMessage: vi.fn(async (_userId: string, msg: Record<string, unknown>) => ({
    id: `msg-${Date.now()}`,
    ...msg,
  })),
}));

describe('AlarmAlert App (Lab 5 · Supabase Auth, PostgreSQL, Capacitor & OneSignal)', () => {
  beforeEach(() => {
    mockState.authenticated = true;
  });

  it('shows AuthPage with Email/Password validation and Google OAuth when signed out', async () => {
    mockState.authenticated = false;
    render(
      <AlarmStoreProvider>
        <AuthPage />
      </AlarmStoreProvider>,
    );

    expect(screen.getByTestId('auth-page')).toBeInTheDocument();
    expect(screen.getByTestId('auth-google-btn')).toBeInTheDocument();

    fireEvent.change(screen.getByTestId('auth-email-input'), { target: { value: 'invalid-email' } });
    fireEvent.change(screen.getByTestId('auth-password-input'), { target: { value: '123' } });
    fireEvent.click(screen.getByTestId('auth-submit-btn'));

    expect(screen.getByTestId('auth-error-banner')).toHaveTextContent(/коректну адресу/i);

    fireEvent.change(screen.getByTestId('auth-email-input'), { target: { value: 'student@example.com' } });
    fireEvent.click(screen.getByTestId('auth-submit-btn'));
    expect(screen.getByTestId('auth-error-banner')).toHaveTextContent(/щонайменше 6 символів/i);
  });

  it('renders App shell without crashing', async () => {
    const { container } = render(<App />);
    await waitFor(() => {
      expect(container).toBeTruthy();
    });
  });

  it('allows selecting 07:43 on the clickable dial and saving a new alarm directly to Supabase', async () => {
    render(
      <AlarmStoreProvider>
        <AlarmsPage />
      </AlarmStoreProvider>,
    );
    expect(screen.getByTestId('alarms-page')).toBeInTheDocument();
    expect(screen.getByTestId('dial-selected-time')).toHaveTextContent('06:23');

    await waitFor(() => {
      expect(screen.getByTestId('alarm-row-07:10')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('dial-hour-7'));
    fireEvent.click(screen.getByTestId('dial-minute-43'));
    expect(screen.getByTestId('dial-selected-time')).toHaveTextContent('07:43');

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

    await waitFor(() => {
      expect(screen.getByTestId('alarm-row-07:43')).toBeInTheDocument();
    });
    const createdRow = screen.getByTestId('alarm-row-07:43');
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
    expect(screen.getByTestId('schedule-iframe').getAttribute('src')).toMatch(/\/schedule\/group\/list$/);
  });

  it('renders SettingsPage with Account/Push tile, authenticated AiBotPage, and MapPickerPage', async () => {
    render(
      <AlarmStoreProvider>
        <SettingsPage />
        <AiBotPage />
        <MapPickerPage />
      </AlarmStoreProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('tile-account')).toHaveTextContent('student.a');
    });
    expect(screen.getByTestId('tile-location')).toHaveTextContent('Житомирська обл. · Житомирський р-н');
    expect(screen.getByTestId('tile-bot')).toHaveTextContent('Активний · Голос');
    expect(screen.getByTestId('chat-empty-state')).toBeInTheDocument();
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

  it('triggers ringing overlay when clear, suppresses alarm during Donetsk alert or frost <= -5C, and enforces push policy', async () => {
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

    expect(isPushSilentByKind('postponed_silent')).toBe(true);
    expect(isPushSilentByKind('info_silent')).toBe(true);
    expect(isPushSilentByKind('ring')).toBe(false);
    expect(isPushSilentByKind('alert_lifted')).toBe(false);

    render(
      <AlarmStoreProvider>
        <AlarmsPage />
        <AlarmRingingOverlay />
      </AlarmStoreProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('test-ring-07:10')).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId('test-ring-07:10'));
    await waitFor(() => {
      expect(screen.getByTestId('alarm-ringing-overlay')).toBeInTheDocument();
    });
    expect(screen.getByTestId('ringing-alarm-time')).toHaveTextContent('07:10');

    fireEvent.click(screen.getByTestId('dismiss-alarm-btn'));
    expect(screen.queryByTestId('alarm-ringing-overlay')).not.toBeInTheDocument();
  });
});
