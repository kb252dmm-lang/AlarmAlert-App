import type { AlarmItem, AppSettingsState, ConditionKey, DayCode, LessonItem } from '../data/mockAlarmData';

const DEFAULT_SUPABASE_URL = 'https://ljpwhvbczlyqzhfqsgww.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_PqQ98sHMWPHMk87q8Exhzg_-a0zfzM-';

const SUPABASE_URL = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) || DEFAULT_SUPABASE_URL).replace(
  /\/$/,
  '',
);
const SUPABASE_KEY =
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) || DEFAULT_SUPABASE_PUBLISHABLE_KEY;

export interface CloudVaultSnapshot {
  alarms: AlarmItem[];
  activeDays: DayCode[];
  activeConditions: ConditionKey[];
  lessons?: LessonItem[];
  settings: Partial<AppSettingsState>;
  syncedAt: string;
}

export interface CloudPushEvent {
  id: number;
  event_type: 'ring' | 'postponed_silent' | 'alert_lifted' | 'test_loud' | 'test_silent';
  alarm_time: string;
  postponed_to: string | null;
  sound_enabled: boolean;
  reason: string | null;
  created_at: string;
}

export interface ConnectVaultResult {
  ok: boolean;
  mode?: 'loaded' | 'created';
  vaultId?: string;
  state?: CloudVaultSnapshot;
  updatedAt?: string;
  expiresAt?: string | null;
  error?: string;
}

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateAccessKey(): string {
  const bytes = new Uint8Array(8);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let raw = '';
  for (let i = 0; i < 8; i += 1) {
    raw += KEY_ALPHABET[bytes[i] % KEY_ALPHABET.length];
  }
  return `AA-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

export function normalizeAccessKey(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/[^A-Z0-9-]/g, '');
}

// Чиста JS-реалізація SHA-256 як резерв, якщо crypto.subtle недоступний (наприклад, у тестовому середовищі)
function sha256Fallback(ascii: string): string {
  const rightRotate = (value: number, amount: number) => (value >>> amount) | (value << (32 - amount));
  const maxWord = Math.pow(2, 32);
  let result = '';
  const words: number[] = [];
  const asciiBitLength = ascii.length * 8;
  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;
  const isComposite: Record<number, number> = {};

  for (let candidate = 2; primeCounter < 64; candidate += 1) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (Math.pow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
      primeCounter += 1;
    }
  }

  let padded = `${ascii}\x80`;
  while ((padded.length % 64) - 56) padded += '\x00';
  for (let i = 0; i < padded.length; i += 1) {
    const j = padded.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length;) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);
    for (let i = 0; i < 64; i += 1) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];
      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (let i = 0; i < 8; i += 1) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i += 1) {
    for (let j = 3; j + 1; j -= 1) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export async function hashAccessKey(rawKey: string): Promise<string> {
  const normalized = normalizeAccessKey(rawKey);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const encoded = new TextEncoder().encode(normalized);
      const digest = await crypto.subtle.digest('SHA-256', encoded);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // fallback below
    }
  }
  return sha256Fallback(normalized);
}

function buildHeaders(keyHash: string, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_KEY,
    'Content-Type': 'application/json',
    'x-client-info': keyHash,
    ...(extra ?? {}),
  };
}

export async function connectOrCreateVault(
  rawKey: string,
  localSnapshot: CloudVaultSnapshot,
): Promise<ConnectVaultResult> {
  const normalized = normalizeAccessKey(rawKey);
  if (normalized.length < 4) {
    return { ok: false, error: 'Ключ має містити щонайменше 4 символи.' };
  }

  try {
    const keyHash = await hashAccessKey(normalized);

    // 1. Перевіряємо, чи вже є хмарний сейф із цим ключем
    const selectRes = await fetch(
      `${SUPABASE_URL}/rest/v1/alarm_vaults?select=id,state,updated_at,expires_at&key_hash=eq.${keyHash}&limit=1`,
      {
        method: 'GET',
        headers: buildHeaders(keyHash),
        signal: AbortSignal.timeout(10000),
      },
    );

    if (!selectRes.ok) {
      return { ok: false, error: `Помилка зʼєднання з Supabase (HTTP ${selectRes.status}).` };
    }

    const rows = (await selectRes.json()) as {
      id: string;
      state: CloudVaultSnapshot;
      updated_at: string;
      expires_at?: string | null;
    }[];
    if (rows.length > 0 && rows[0].id) {
      const existing = rows[0];
      const isFreshPreissued = !existing.state || !Array.isArray(existing.state.alarms);
      if (isFreshPreissued) {
        await fetch(`${SUPABASE_URL}/rest/v1/alarm_vaults?key_hash=eq.${keyHash}`, {
          method: 'PATCH',
          headers: buildHeaders(keyHash),
          body: JSON.stringify({ state: localSnapshot }),
          signal: AbortSignal.timeout(10000),
        });
        return {
          ok: true,
          mode: 'created',
          vaultId: existing.id,
          state: localSnapshot,
          updatedAt: existing.updated_at,
          expiresAt: existing.expires_at ?? null,
        };
      }
      return {
        ok: true,
        mode: 'loaded',
        vaultId: existing.id,
        state: existing.state,
        updatedAt: existing.updated_at,
        expiresAt: existing.expires_at ?? null,
      };
    }

    // 2. Якщо ключа ще немає — створюємо новий сейф із поточними будильниками
    const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/alarm_vaults`, {
      method: 'POST',
      headers: buildHeaders(keyHash, { Prefer: 'return=representation' }),
      body: JSON.stringify({
        key_hash: keyHash,
        state: localSnapshot,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (insertRes.status === 409) {
      return { ok: false, error: 'Термін дії цього ключа закінчився.' };
    }

    if (!insertRes.ok) {
      return { ok: false, error: `Не вдалося створити ключ у Supabase (HTTP ${insertRes.status}).` };
    }

    const created = (await insertRes.json()) as {
      id: string;
      state: CloudVaultSnapshot;
      updated_at: string;
      expires_at?: string | null;
    }[];
    if (created.length === 0) {
      return { ok: false, error: 'Порожня відповідь від Supabase.' };
    }

    return {
      ok: true,
      mode: 'created',
      vaultId: created[0].id,
      state: created[0].state,
      updatedAt: created[0].updated_at,
      expiresAt: created[0].expires_at ?? null,
    };
  } catch {
    return { ok: false, error: 'Немає звʼязку з Supabase. Перевірте інтернет.' };
  }
}

export async function saveVaultState(
  rawKey: string,
  snapshot: CloudVaultSnapshot,
): Promise<{ ok: boolean; updatedAt?: string }> {
  const normalized = normalizeAccessKey(rawKey);
  if (normalized.length < 4) return { ok: false };

  try {
    const keyHash = await hashAccessKey(normalized);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/alarm_vaults?key_hash=eq.${keyHash}`, {
      method: 'PATCH',
      headers: buildHeaders(keyHash, { Prefer: 'return=representation' }),
      body: JSON.stringify({ state: snapshot }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) return { ok: false };
    const rows = (await res.json()) as { updated_at?: string }[];
    return { ok: true, updatedAt: rows[0]?.updated_at };
  } catch {
    return { ok: false };
  }
}

export async function logCloudPushEvent(
  rawKey: string,
  vaultId: string,
  event: Omit<CloudPushEvent, 'id' | 'created_at'>,
): Promise<boolean> {
  if (!rawKey || !vaultId) return false;
  try {
    const keyHash = await hashAccessKey(rawKey);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/push_events`, {
      method: 'POST',
      headers: buildHeaders(keyHash),
      body: JSON.stringify({
        vault_id: vaultId,
        ...event,
      }),
      signal: AbortSignal.timeout(6000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchCloudPushEvents(rawKey: string, vaultId: string, limit = 8): Promise<CloudPushEvent[]> {
  if (!rawKey || !vaultId) return [];
  try {
    const keyHash = await hashAccessKey(rawKey);
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/push_events?select=id,event_type,alarm_time,postponed_to,sound_enabled,reason,created_at&vault_id=eq.${vaultId}&order=created_at.desc&limit=${limit}`,
      {
        method: 'GET',
        headers: buildHeaders(keyHash),
        signal: AbortSignal.timeout(8000),
      },
    );
    if (!res.ok) return [];
    return (await res.json()) as CloudPushEvent[];
  } catch {
    return [];
  }
}
