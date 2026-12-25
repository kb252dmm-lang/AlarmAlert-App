import type {
  AlarmItem,
  AppLanguage,
  AppSettingsState,
  ChatMessage,
  ConditionKey,
  DayCode,
  GridDensity,
  RegionOption,
  SmartAlarmChip,
} from '../data/mockAlarmData';

import { DEFAULT_SELECTED_LOCATION, type SelectedLocation } from './geocodingApi';
import type { TransportProfile } from './routeApi';
import { supabase } from './supabaseClient';

export interface DbAlarmRow {
  id: string;
  user_id: string;
  time: string;
  label: string;
  location_label: string;
  oblast_name_ua: string;
  lat: number | null;
  lon: number | null;
  enabled: boolean;
  conditions: string[];
  days: string;
  created_at: string;
  updated_at: string;
}

export interface DbRegionRow {
  id: string;
  name_ua: string;
  name_en: string;
  oblast_name_ua: string;
  short_subtitle: string;
  lat: number;
  lon: number;
}

export interface DbUserSettingsRow {
  user_id: string;
  region_id: string | null;
  selected_location: SelectedLocation;
  alerts_enabled: boolean;
  weather_enabled: boolean;
  vibration_enabled: boolean;
  melody: string;
  theme_label: string;
  grid_density: GridDensity;
  language: AppLanguage;
  transport_profile: TransportProfile;
  active_days: DayCode[];
  active_conditions: ConditionKey[];
  updated_at: string;
}

export interface DbChatMessageRow {
  id: string;
  user_id: string;
  sender: 'user' | 'bot';
  text: string;
  timestamp_label: string;
  provider_badge: string | null;
  smart_alarm_chip: SmartAlarmChip | null;
  created_at: string;
}

const VALID_CONDITIONS = new Set<ConditionKey>(['alert', 'rain', 'frost']);
const VALID_DAYS = new Set<DayCode>(['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд']);

function sanitizeConditions(raw: unknown): ConditionKey[] {
  if (!Array.isArray(raw)) return ['alert'];
  return raw.filter(
    (item): item is ConditionKey => typeof item === 'string' && VALID_CONDITIONS.has(item as ConditionKey),
  );
}

function sanitizeDays(raw: unknown): DayCode[] {
  if (!Array.isArray(raw)) return ['Пн', 'Вт', 'Ср', 'Пт'];
  const filtered = raw.filter((item): item is DayCode => typeof item === 'string' && VALID_DAYS.has(item as DayCode));
  return filtered.length > 0 ? filtered : ['Пн'];
}

export function mapDbAlarmToItem(row: DbAlarmRow): AlarmItem {
  return {
    id: row.id,
    time: row.time,
    label: row.label || row.location_label,
    locationLabel: row.location_label,
    oblastNameUa: row.oblast_name_ua,
    lat: row.lat ?? undefined,
    lon: row.lon ?? undefined,
    enabled: row.enabled,
    conditions: sanitizeConditions(row.conditions),
    days: row.days,
  };
}

export function mapDbRegionToOption(row: DbRegionRow): RegionOption {
  return {
    name: row.name_ua,
    nameEn: row.name_en,
    oblastNameUa: row.oblast_name_ua,
    shortSubtitle: row.short_subtitle,
    temperature: '—',
    hasActiveAlert: false,
    lat: row.lat,
    lon: row.lon,
    startLonLat: [row.lon, row.lat],
  };
}

export async function fetchSharedRegions(): Promise<RegionOption[]> {
  const { data, error } = await supabase
    .from('alert_regions')
    .select('id, name_ua, name_en, oblast_name_ua, short_subtitle, lat, lon')
    .order('name_ua', { ascending: true });

  if (error) {
    throw new Error(`Не вдалося завантажити довідник регіонів: ${error.message}`);
  }
  return ((data ?? []) as DbRegionRow[]).map(mapDbRegionToOption);
}

export async function fetchUserAlarms(): Promise<AlarmItem[]> {
  const { data, error } = await supabase
    .from('alarms')
    .select(
      'id, user_id, time, label, location_label, oblast_name_ua, lat, lon, enabled, conditions, days, created_at, updated_at',
    )
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Не вдалося завантажити будильники: ${error.message}`);
  }
  return ((data ?? []) as DbAlarmRow[]).map(mapDbAlarmToItem);
}

export async function fetchAlarmById(alarmId: string): Promise<AlarmItem | null> {
  const { data, error } = await supabase
    .from('alarms')
    .select(
      'id, user_id, time, label, location_label, oblast_name_ua, lat, lon, enabled, conditions, days, created_at, updated_at',
    )
    .eq('id', alarmId)
    .maybeSingle();

  if (error) {
    throw new Error(`Помилка завантаження будильника: ${error.message}`);
  }
  return data ? mapDbAlarmToItem(data as DbAlarmRow) : null;
}

export async function insertUserAlarm(userId: string, alarm: Omit<AlarmItem, 'id'>): Promise<AlarmItem> {
  const { data, error } = await supabase
    .from('alarms')
    .insert({
      user_id: userId,
      time: alarm.time,
      label: alarm.label ?? alarm.locationLabel ?? '',
      location_label: alarm.locationLabel ?? 'Житомирська обл. · Житомирський р-н',
      oblast_name_ua: alarm.oblastNameUa ?? 'Житомирська область',
      lat: alarm.lat ?? null,
      lon: alarm.lon ?? null,
      enabled: alarm.enabled,
      conditions: alarm.conditions,
      days: alarm.days,
    })
    .select(
      'id, user_id, time, label, location_label, oblast_name_ua, lat, lon, enabled, conditions, days, created_at, updated_at',
    )
    .single();

  if (error || !data) {
    throw new Error(`Не вдалося зберегти будильник у Supabase: ${error?.message ?? 'порожня відповідь'}`);
  }
  return mapDbAlarmToItem(data as DbAlarmRow);
}

export async function updateUserAlarm(
  alarmId: string,
  patch: Partial<
    Pick<
      AlarmItem,
      'time' | 'label' | 'enabled' | 'conditions' | 'days' | 'locationLabel' | 'oblastNameUa' | 'lat' | 'lon'
    >
  >,
): Promise<AlarmItem> {
  const payload: Record<string, unknown> = {};
  if (patch.time !== undefined) payload.time = patch.time;
  if (patch.label !== undefined) payload.label = patch.label;
  if (patch.enabled !== undefined) payload.enabled = patch.enabled;
  if (patch.conditions !== undefined) payload.conditions = patch.conditions;
  if (patch.days !== undefined) payload.days = patch.days;
  if (patch.locationLabel !== undefined) payload.location_label = patch.locationLabel;
  if (patch.oblastNameUa !== undefined) payload.oblast_name_ua = patch.oblastNameUa;
  if (patch.lat !== undefined) payload.lat = patch.lat;
  if (patch.lon !== undefined) payload.lon = patch.lon;

  const { data, error } = await supabase
    .from('alarms')
    .update(payload)
    .eq('id', alarmId)
    .select(
      'id, user_id, time, label, location_label, oblast_name_ua, lat, lon, enabled, conditions, days, created_at, updated_at',
    )
    .single();

  if (error || !data) {
    throw new Error(`Не вдалося оновити будильник у Supabase: ${error?.message ?? 'немає доступу'}`);
  }
  return mapDbAlarmToItem(data as DbAlarmRow);
}

export async function deleteUserAlarm(alarmId: string): Promise<void> {
  const { error } = await supabase.from('alarms').delete().eq('id', alarmId);
  if (error) {
    throw new Error(`Не вдалося видалити будильник із Supabase: ${error.message}`);
  }
}

export async function fetchUserSettings(userId: string): Promise<{
  settings: Partial<AppSettingsState>;
  activeDays: DayCode[];
  activeConditions: ConditionKey[];
} | null> {
  const { data, error } = await supabase
    .from('user_settings')
    .select(
      'user_id, region_id, selected_location, alerts_enabled, weather_enabled, vibration_enabled, melody, theme_label, grid_density, language, transport_profile, active_days, active_conditions, updated_at',
    )
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    throw new Error(`Не вдалося завантажити налаштування: ${error.message}`);
  }
  if (!data) return null;

  const row = data as DbUserSettingsRow;
  return {
    settings: {
      selectedLocation: row.selected_location?.oblastShort ? row.selected_location : DEFAULT_SELECTED_LOCATION,
      alertsEnabled: row.alerts_enabled,
      weatherEnabled: row.weather_enabled,
      vibrationEnabled: row.vibration_enabled,
      melody: row.melody,
      themeLabel: row.theme_label,
      gridDensity: row.grid_density === '2x2' ? '2x2' : '3x3',
      language: row.language === 'en' ? 'en' : 'uk',
      transportProfile: row.transport_profile,
    },
    activeDays: sanitizeDays(row.active_days),
    activeConditions: sanitizeConditions(row.active_conditions),
  };
}

export async function upsertUserSettings(
  userId: string,
  settings: AppSettingsState,
  activeDays: DayCode[],
  activeConditions: ConditionKey[],
): Promise<void> {
  const { error } = await supabase.from('user_settings').upsert(
    {
      user_id: userId,
      selected_location: settings.selectedLocation,
      alerts_enabled: settings.alertsEnabled,
      weather_enabled: settings.weatherEnabled,
      vibration_enabled: settings.vibrationEnabled,
      melody: settings.melody,
      theme_label: settings.themeLabel,
      grid_density: settings.gridDensity,
      language: settings.language,
      transport_profile: settings.transportProfile,
      active_days: activeDays,
      active_conditions: activeConditions,
    },
    { onConflict: 'user_id' },
  );
  if (error) {
    throw new Error(`Не вдалося зберегти налаштування в Supabase: ${error.message}`);
  }
}

export async function fetchUserChatMessages(): Promise<ChatMessage[]> {
  const { data, error } = await supabase
    .from('chat_messages')
    .select('id, user_id, sender, text, timestamp_label, provider_badge, smart_alarm_chip, created_at')
    .order('created_at', { ascending: true })
    .limit(80);

  if (error) {
    throw new Error(`Не вдалося завантажити історію чату: ${error.message}`);
  }
  return ((data ?? []) as DbChatMessageRow[]).map((row) => ({
    id: row.id,
    sender: row.sender,
    text: row.text,
    timestamp: row.timestamp_label,
    providerBadge: row.provider_badge ?? undefined,
    smartAlarmChip: row.smart_alarm_chip ?? undefined,
  }));
}

export async function insertUserChatMessage(userId: string, msg: Omit<ChatMessage, 'id'>): Promise<ChatMessage> {
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      user_id: userId,
      sender: msg.sender,
      text: msg.text,
      timestamp_label: msg.timestamp,
      provider_badge: msg.providerBadge ?? null,
      smart_alarm_chip: msg.smartAlarmChip ?? null,
    })
    .select('id, user_id, sender, text, timestamp_label, provider_badge, smart_alarm_chip, created_at')
    .single();

  if (error || !data) {
    throw new Error(`Не вдалося зберегти повідомлення: ${error?.message ?? 'порожня відповідь'}`);
  }
  const row = data as DbChatMessageRow;
  return {
    id: row.id,
    sender: row.sender,
    text: row.text,
    timestamp: row.timestamp_label,
    providerBadge: row.provider_badge ?? undefined,
    smartAlarmChip: row.smart_alarm_chip ?? undefined,
  };
}
