import { FLIGHT_API_ORIGIN } from './apiOrigin';
import { calculateBearingDeg, calculateDistanceNm } from '../data/aircraftDecoder';

export interface OffshoreBuoyStation {
  id: string;
  name: string;
  lat: number;
  lon: number;
  observedAt: number;
  windDirDeg: number | null;
  windSpeedKts: number | null;
  windGustKts: number | null;
  waveHeightM: number | null;
  wavePeriodSec: number | null;
  pressureHpa: number | null;
  airTempC: number | null;
  seaTempC: number | null;
  visibilityNm: number | null;
}

export interface NearbyBuoyReading extends OffshoreBuoyStation {
  distanceNm: number;
  bearingDeg: number;
}

const COMPASS_8 = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

export function compass8FromBearing(deg: number): string {
  return COMPASS_8[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

let buoyCache: { fetchedAt: number; stations: OffshoreBuoyStation[] } | null = null;
const BUOY_CLIENT_CACHE_MS = 10 * 60_000;

/**
 * Fetches genuine measured UK Met Office / WMO offshore platform AWS & marine buoy observations
 * from the ChopperCheck relay (/api/buoys, sourced from NOAA NDBC WMO GTS latest_obs).
 * Degrades quietly to [] if unavailable.
 */
export async function fetchOffshoreBuoyStations(
  signal?: AbortSignal,
  forceRefresh = false
): Promise<OffshoreBuoyStation[]> {
  if (!forceRefresh && buoyCache && Date.now() - buoyCache.fetchedAt < BUOY_CLIENT_CACHE_MS) {
    return buoyCache.stations;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    const onAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        return buoyCache?.stations ?? [];
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      const res = await fetch(`${FLIGHT_API_ORIGIN}/api/buoys`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) return buoyCache?.stations ?? [];
      const data = await res.json();
      const raw = Array.isArray(data?.stations) ? data.stations : [];
      const valid: OffshoreBuoyStation[] = raw.filter(
        (s: any) =>
          s &&
          typeof s.id === 'string' &&
          typeof s.name === 'string' &&
          typeof s.lat === 'number' &&
          typeof s.lon === 'number' &&
          Number.isFinite(s.lat) &&
          Number.isFinite(s.lon) &&
          typeof s.observedAt === 'number'
      );
      buoyCache = { fetchedAt: Date.now(), stations: valid };
      return valid;
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  } catch {
    return buoyCache?.stations ?? [];
  }
}

export function findNearestOffshoreBuoys(
  lat: number,
  lon: number,
  stations: OffshoreBuoyStation[],
  maxDistanceNm = 150,
  limit = 3
): NearbyBuoyReading[] {
  const maxAgeMs = 6 * 3600_000;
  const now = Date.now();
  return stations
    .filter((s) => now - s.observedAt <= maxAgeMs)
    .map((s) => ({
      ...s,
      distanceNm: Math.round(calculateDistanceNm(lat, lon, s.lat, s.lon)),
      bearingDeg: Math.round(calculateBearingDeg(lat, lon, s.lat, s.lon)),
    }))
    .filter((s) => s.distanceNm <= maxDistanceNm)
    .sort((a, b) => {
      // Prefer stations with wave or wind data over pressure-only when within 25 NM of each other
      const aHasWave = a.waveHeightM !== null ? 0 : 1;
      const bHasWave = b.waveHeightM !== null ? 0 : 1;
      if (aHasWave !== bHasWave && Math.abs(a.distanceNm - b.distanceNm) <= 25) {
        return aHasWave - bHasWave;
      }
      return a.distanceNm - b.distanceNm;
    })
    .slice(0, limit);
}
