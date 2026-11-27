export interface WeatherResult {
  temperatureC: number;
  temperatureLabel: string;
  isRaining: boolean;
  isFreezing: boolean;
  timezone: string;
  source: 'Open-Meteo Live' | 'Fallback';
  updatedAt: string;
}

export interface LocationDateTimeInfo {
  timeHHMMSS: string;
  timeHHMM: string;
  dateShort: string;
  weekdayUa: string;
  fullLabel: string;
  timezone: string;
}

export function formatLocationDateTime(timezone: string, now: Date = new Date()): LocationDateTimeInfo {
  const safeTz = timezone || 'Europe/Kyiv';
  try {
    const timeHHMMSS = new Intl.DateTimeFormat('uk-UA', {
      timeZone: safeTz,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(now);
    const timeHHMM = timeHHMMSS.slice(0, 5);
    const dateShort = new Intl.DateTimeFormat('uk-UA', {
      timeZone: safeTz,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(now);
    const weekdayUa = new Intl.DateTimeFormat('uk-UA', {
      timeZone: safeTz,
      weekday: 'long',
    }).format(now);

    return {
      timeHHMMSS,
      timeHHMM,
      dateShort,
      weekdayUa,
      fullLabel: `${dateShort} (${weekdayUa}), ${timeHHMMSS} [${safeTz}]`,
      timezone: safeTz,
    };
  } catch {
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    const mo = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    return {
      timeHHMMSS: `${hh}:${mm}:${ss}`,
      timeHHMM: `${hh}:${mm}`,
      dateShort: `${dd}.${mo}.${yyyy}`,
      weekdayUa: '',
      fullLabel: `${dd}.${mo}.${yyyy}, ${hh}:${mm}:${ss} [Europe/Kyiv]`,
      timezone: 'Europe/Kyiv',
    };
  }
}

export async function fetchLiveWeather(lat: number, lon: number): Promise<WeatherResult> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,precipitation,rain,weather_code&timezone=auto`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      timezone?: string;
      current?: {
        temperature_2m?: number;
        precipitation?: number;
        rain?: number;
        weather_code?: number;
      };
    };

    const temp = Math.round(data.current?.temperature_2m ?? 1);
    const precip = (data.current?.precipitation ?? 0) + (data.current?.rain ?? 0);
    const code = data.current?.weather_code ?? 0;
    const isRaining = precip > 0 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82);
    const timezone = data.timezone || 'Europe/Kyiv';

    return {
      temperatureC: temp,
      temperatureLabel: `${temp > 0 ? `+${temp}` : temp}°C`,
      isRaining,
      isFreezing: temp <= -5,
      timezone,
      source: 'Open-Meteo Live',
      updatedAt: new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }),
    };
  } catch {
    return {
      temperatureC: 1,
      temperatureLabel: '+1°C',
      isRaining: false,
      isFreezing: false,
      timezone: 'Europe/Kyiv',
      source: 'Fallback',
      updatedAt: new Date().toLocaleTimeString('uk-UA', { hour: '2-digit', minute: '2-digit' }),
    };
  }
}
