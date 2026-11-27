export interface SelectedLocation {
  oblast: string;
  oblastShort: string;
  raion: string;
  raionShort: string;
  settlement: string;
  lat: number;
  lon: number;
}

export const DEFAULT_SELECTED_LOCATION: SelectedLocation = {
  oblast: 'Житомирська область',
  oblastShort: 'Житомирська обл.',
  raion: 'Житомирський район',
  raionShort: 'Житомирський р-н',
  settlement: 'м. Житомир',
  lat: 50.2547,
  lon: 28.6587,
};

export function shortenOblast(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'Житомирська обл.';
  if (/автономна республіка крим/i.test(clean)) return 'АР Крим';
  if (/^місто\s+/i.test(clean)) return clean.replace(/^місто\s+/i, 'м. ');
  return clean.replace(/\s+область$/i, ' обл.');
}

export function shortenRaion(raw: string): string {
  const clean = raw.trim();
  if (!clean) return 'Житомирський р-н';
  return clean
    .replace(/\s+район$/i, ' р-н')
    .replace(/\s+міська громада$/i, ' ТГ')
    .replace(/\s+селищна громада$/i, ' ТГ')
    .replace(/\s+сільська громада$/i, ' ТГ');
}

export function formatLocationSubtitle(loc: SelectedLocation): string {
  return `${loc.oblastShort} · ${loc.raionShort}`;
}

interface BigDataAdminItem {
  name?: string;
  adminLevel?: number;
  description?: string;
}

interface BigDataCloudResponse {
  principalSubdivision?: string;
  city?: string;
  locality?: string;
  localityInfo?: {
    administrative?: BigDataAdminItem[];
  };
}

interface NominatimReverseResponse {
  name?: string;
  address?: {
    state?: string;
    county?: string;
    district?: string;
    borough?: string;
    municipality?: string;
    city?: string;
    town?: string;
    village?: string;
  };
}

export interface SearchPlaceResult {
  displayName: string;
  lat: number;
  lon: number;
}

export function parseGoogleMapsCoords(input: string): { lat: number; lon: number } | null {
  const trimmed = input.trim();
  const atMatch = trimmed.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) {
    return { lat: Number(atMatch[1]), lon: Number(atMatch[2]) };
  }
  const bangMatch = trimmed.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (bangMatch) {
    return { lat: Number(bangMatch[1]), lon: Number(bangMatch[2]) };
  }
  const pairMatch = trimmed.match(/^(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)$/);
  if (pairMatch) {
    return { lat: Number(pairMatch[1]), lon: Number(pairMatch[2]) };
  }
  return null;
}

export async function reverseGeocodeUa(lat: number, lon: number): Promise<SelectedLocation> {
  const roundedLat = Number(lat.toFixed(5));
  const roundedLon = Number(lon.toFixed(5));

  // 1. Primary: BigDataCloud Ukrainian reverse geocoder (fast, CORS-enabled, administrative levels)
  try {
    const res = await fetch(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${roundedLat}&longitude=${roundedLon}&localityLanguage=uk`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (res.ok) {
      const data = (await res.json()) as BigDataCloudResponse;
      const admins = data.localityInfo?.administrative ?? [];
      const level4 = admins.find((a) => a.adminLevel === 4)?.name;
      const level6 = admins.find((a) => a.adminLevel === 6)?.name;
      const level10 = admins.find((a) => a.adminLevel === 10)?.name;
      const level7 = admins.find((a) => a.adminLevel === 7)?.name;

      const rawOblast = level4 || data.principalSubdivision || '';
      const rawRaion = level6 || level10 || level7 || data.city || data.locality || '';
      const settlement = data.locality || data.city || rawRaion || 'Обрана точка';

      if (rawOblast || rawRaion) {
        const finalOblast = rawOblast || settlement;
        const finalRaion = rawRaion || settlement;
        return {
          oblast: finalOblast,
          oblastShort: shortenOblast(finalOblast),
          raion: finalRaion,
          raionShort: shortenRaion(finalRaion),
          settlement,
          lat: roundedLat,
          lon: roundedLon,
        };
      }
    }
  } catch {
    // Fall through to Nominatim
  }

  // 2. Fallback: OpenStreetMap Nominatim Ukrainian reverse geocoder
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${roundedLat}&lon=${roundedLon}&accept-language=uk`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (res.ok) {
      const data = (await res.json()) as NominatimReverseResponse;
      const addr = data.address ?? {};
      const rawOblast = addr.state || addr.city || 'Україна';
      const rawRaion =
        addr.county ||
        addr.district ||
        addr.borough ||
        addr.municipality ||
        addr.city ||
        addr.town ||
        addr.village ||
        'Район';
      const settlement = addr.city || addr.town || addr.village || data.name || rawRaion;

      return {
        oblast: rawOblast,
        oblastShort: shortenOblast(rawOblast),
        raion: rawRaion,
        raionShort: shortenRaion(rawRaion),
        settlement,
        lat: roundedLat,
        lon: roundedLon,
      };
    }
  } catch {
    // Fallback to coordinate label
  }

  return {
    oblast: 'Обрана область',
    oblastShort: `${roundedLat.toFixed(2)}°N`,
    raion: 'Обраний район',
    raionShort: `${roundedLon.toFixed(2)}°E`,
    settlement: `${roundedLat.toFixed(4)}, ${roundedLon.toFixed(4)}`,
    lat: roundedLat,
    lon: roundedLon,
  };
}

export async function searchPlacesUa(query: string): Promise<SearchPlaceResult[]> {
  const clean = query.trim();
  if (!clean) return [];

  const directCoords = parseGoogleMapsCoords(clean);
  if (directCoords) {
    return [
      {
        displayName: `Координати Google Maps (${directCoords.lat.toFixed(4)}, ${directCoords.lon.toFixed(4)})`,
        lat: directCoords.lat,
        lon: directCoords.lon,
      },
    ];
  }

  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(clean)}&accept-language=uk&limit=5`,
      { signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return [];
    const items = (await res.json()) as { display_name?: string; lat?: string; lon?: string }[];
    return items
      .filter((it) => it.lat && it.lon && it.display_name)
      .map((it) => ({
        displayName: String(it.display_name),
        lat: Number(it.lat),
        lon: Number(it.lon),
      }));
  } catch {
    return [];
  }
}
