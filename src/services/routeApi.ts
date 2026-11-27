export type TransportProfile = 'foot-walking' | 'driving-car' | 'cycling-regular';

export interface RouteSummary {
  distanceKm: number;
  durationMin: number;
  profile: TransportProfile;
  source: 'OpenRouteService API' | 'OSRM OpenStreetMap' | 'Offline Estimate';
  geometryCoords: [number, number][];
  errorHint?: string;
}

// Цільова точка маршруту: Житомирська політехніка [lon, lat]
export const UNIVERSITY_COORDS: [number, number] = [28.6368, 50.2442];

const OSRM_PROFILE_MAP: Record<TransportProfile, string> = {
  'foot-walking': 'foot',
  'driving-car': 'driving',
  'cycling-regular': 'bike',
};

function haversineKm(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[1])) * Math.cos(toRad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(s), Math.sqrt(1 - s));
}

export async function fetchCommuteRoute(params: {
  startCoords: [number, number];
  endCoords?: [number, number];
  profile: TransportProfile;
  orsApiKey?: string;
  orsWebhookUrl?: string;
}): Promise<RouteSummary> {
  const endCoords = params.endCoords ?? UNIVERSITY_COORDS;
  const key = params.orsApiKey?.trim() ?? '';
  const webhookUrl = params.orsWebhookUrl?.trim() ?? '';

  // 0. Якщо вказано вебхук маршруту (наприклад /api/openroute або n8n Webhook)
  if (webhookUrl.length > 0) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(key ? { Authorization: key } : {}),
        },
        body: JSON.stringify({
          startCoords: params.startCoords,
          endCoords,
          coordinates: [params.startCoords, endCoords],
          profile: params.profile,
          apiKey: key || undefined,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (response.ok) {
        const data = (await response.json()) as {
          distanceKm?: number;
          durationMin?: number;
          geometryCoords?: [number, number][];
          features?: {
            geometry?: { coordinates?: [number, number][] };
            properties?: { summary?: { distance?: number; duration?: number } };
          }[];
        };
        if (typeof data.distanceKm === 'number' && typeof data.durationMin === 'number') {
          return {
            distanceKm: Math.max(0.1, Number(data.distanceKm.toFixed(1))),
            durationMin: Math.max(1, Math.round(data.durationMin)),
            profile: params.profile,
            source: 'OpenRouteService API',
            geometryCoords: data.geometryCoords ?? [params.startCoords, endCoords],
          };
        }
        const feature = data.features?.[0];
        const dm = feature?.properties?.summary?.distance;
        const ds = feature?.properties?.summary?.duration;
        if (typeof dm === 'number' && typeof ds === 'number') {
          return {
            distanceKm: Math.max(0.1, Number((dm / 1000).toFixed(1))),
            durationMin: Math.max(1, Math.round(ds / 60)),
            profile: params.profile,
            source: 'OpenRouteService API',
            geometryCoords: feature?.geometry?.coordinates ?? [params.startCoords, endCoords],
          };
        }
      }
    } catch {
      // Перехід до прямого OpenRouteService або OSRM
    }
  }

  // 1. OpenRouteService API (офіційний запит при наявності ключа)
  if (key.length > 0) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const response = await fetch(`https://api.openrouteservice.org/v2/directions/${params.profile}/geojson`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: key,
        },
        body: JSON.stringify({
          coordinates: [params.startCoords, endCoords],
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!response.ok) {
        throw new Error(`OpenRouteService HTTP ${response.status}`);
      }

      const data = (await response.json()) as {
        features?: {
          geometry?: { coordinates?: [number, number][] };
          properties?: { summary?: { distance?: number; duration?: number } };
        }[];
      };

      const feature = data.features?.[0];
      const distanceMeters = feature?.properties?.summary?.distance;
      const durationSeconds = feature?.properties?.summary?.duration;
      const coords = feature?.geometry?.coordinates ?? [params.startCoords, endCoords];

      if (typeof distanceMeters === 'number' && typeof durationSeconds === 'number') {
        return {
          distanceKm: Math.max(0.1, Number((distanceMeters / 1000).toFixed(1))),
          durationMin: Math.max(1, Math.round(durationSeconds / 60)),
          profile: params.profile,
          source: 'OpenRouteService API',
          geometryCoords: coords,
        };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ORS error';
      // Якщо ключ невірний або таймаут — переходимо до відкритого OSRM із чесним зауваженням
      const osrmFallback = await fetchOsrmRoute(params.startCoords, endCoords, params.profile);
      return {
        ...osrmFallback,
        errorHint: `ORS помилка (${msg}) — використано OSRM`,
      };
    }
  }

  // 2. Безкоштовний відкритий OSRM (без API-ключа)
  return fetchOsrmRoute(params.startCoords, endCoords, params.profile);
}

async function fetchOsrmRoute(
  startCoords: [number, number],
  endCoords: [number, number],
  profile: TransportProfile,
): Promise<RouteSummary> {
  const osrmProfile = OSRM_PROFILE_MAP[profile];
  const url = `https://router.project-osrm.org/route/v1/${osrmProfile}/${startCoords[0]},${startCoords[1]};${endCoords[0]},${endCoords[1]}?overview=simplified&geometries=geojson`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!response.ok) throw new Error(`OSRM HTTP ${response.status}`);
    const data = (await response.json()) as {
      routes?: {
        distance?: number;
        duration?: number;
        geometry?: { coordinates?: [number, number][] };
      }[];
    };

    const route = data.routes?.[0];
    if (route && typeof route.distance === 'number' && typeof route.duration === 'number') {
      return {
        distanceKm: Math.max(0.1, Number((route.distance / 1000).toFixed(1))),
        durationMin: Math.max(1, Math.round(route.duration / 60)),
        profile,
        source: 'OSRM OpenStreetMap',
        geometryCoords: route.geometry?.coordinates ?? [startCoords, endCoords],
      };
    }
  } catch {
    // Offline fallback
  }

  const straightKm = Math.max(0.8, haversineKm(startCoords, endCoords) * 1.25);
  const speedKmh = profile === 'driving-car' ? 42 : profile === 'cycling-regular' ? 16 : 4.8;
  return {
    distanceKm: Number(straightKm.toFixed(1)),
    durationMin: Math.max(5, Math.round((straightKm / speedKmh) * 60)),
    profile,
    source: 'Offline Estimate',
    geometryCoords: [startCoords, endCoords],
  };
}
