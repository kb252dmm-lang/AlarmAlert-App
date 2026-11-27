import { UKRAINE_OBLASTS } from '../data/ukraineOblasts';

export interface AlertsSnapshot {
  oblastAlerts: Record<string, boolean>;
  source: 'Ubilling Live API' | 'Cached Fallback';
  updatedAt: string;
}

interface UbillingResponse {
  states?: Record<string, { alertnow?: boolean; changed?: string }>;
}

function buildDefaultAlertsMap(): Record<string, boolean> {
  const result: Record<string, boolean> = {};
  for (const oblast of UKRAINE_OBLASTS) {
    result[oblast.nameUa] = oblast.isAlertDefault;
  }
  return result;
}

function normalizeOblastStem(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^м\.\s*/i, '')
    .replace(/^місто\s+/i, '')
    .replace(/\s+область$/i, '')
    .replace(/\s+обл\.?$/i, '')
    .replace(/^автономна республіка\s+/i, '')
    .replace(/^ар\s+/i, '')
    .trim();
}

/**
 * Гнучкий пошук статусу повітряної тривоги за назвою області (повна, скорочена "Донецька обл.", "м. Київ" тощо).
 */
export function lookupOblastAlert(oblastAlerts: Record<string, boolean>, rawOblast: string): boolean {
  const clean = rawOblast.trim();
  if (!clean) return false;

  if (typeof oblastAlerts[clean] === 'boolean') {
    return oblastAlerts[clean];
  }

  const targetStem = normalizeOblastStem(clean);
  if (!targetStem) return false;

  // Окремий випадок: місто Київ vs Київська область
  if (targetStem === 'київ' && typeof oblastAlerts['м. Київ'] === 'boolean') {
    return oblastAlerts['м. Київ'];
  }

  for (const [key, value] of Object.entries(oblastAlerts)) {
    const keyStem = normalizeOblastStem(key);
    if (keyStem === targetStem || keyStem.startsWith(targetStem) || targetStem.startsWith(keyStem)) {
      return value;
    }
  }

  return false;
}

export async function fetchLiveUkraineAlerts(): Promise<AlertsSnapshot> {
  const isCapacitorNative =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:');
  const apiBase = ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(/\/$/, '');

  const endpoints = isCapacitorNative
    ? ['https://ubilling.net.ua/aerialalerts/', `${apiBase}/api/alerts`]
    : [`${apiBase}/api/alerts`];

  for (const url of endpoints) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);

      if (!response.ok) continue;

      const data = (await response.json()) as UbillingResponse;
      if (!data.states || Object.keys(data.states).length === 0) continue;

      const oblastAlerts = buildDefaultAlertsMap();
      // Копіюємо УСІ регіони з живого API (включно з "м. Київ", "Севастополь" та всіма областями)
      for (const [stateName, entry] of Object.entries(data.states)) {
        if (entry && typeof entry.alertnow === 'boolean') {
          oblastAlerts[stateName] = entry.alertnow;
        }
      }

      return {
        oblastAlerts,
        source: 'Ubilling Live API',
        updatedAt: new Date().toLocaleTimeString('uk-UA', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
      };
    } catch {
      // Try next endpoint or fallback
    }
  }

  return {
    oblastAlerts: buildDefaultAlertsMap(),
    source: 'Cached Fallback',
    updatedAt: new Date().toLocaleTimeString('uk-UA', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  };
}
