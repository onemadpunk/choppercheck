import { FLIGHT_API_ORIGIN } from './apiOrigin';

export interface LiveRigPosition {
  lat: number;
  lon: number;
  updatedAt: number;
  source: string;
  sog?: number;
  cog?: number;
}

const MMSI_RE = /^\d{9}$/;
const MIN_LAT = 48;
const MAX_LAT = 70;
const MIN_LON = -12;
const MAX_LON = 15;

export function isValidNorthSeaRigCoord(lat: unknown, lon: unknown): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= MIN_LAT &&
    lat <= MAX_LAT &&
    lon >= MIN_LON &&
    lon <= MAX_LON
  );
}

/**
 * Fetches live AIS coordinates for mobile drilling rigs (MODUs) from the ChopperCheck relay
 * (backed by free BarentsWatch Satellite+Coastal AIS and AISStream.io when configured).
 * Always degrades silently to {} so the app runs autonomously with zero errors even when
 * no AIS API credentials are configured on the relay.
 */
export async function fetchLiveMobileRigPositions(
  mmsis: string[],
  signal?: AbortSignal
): Promise<Record<string, LiveRigPosition>> {
  const cleanMmsis = Array.from(new Set(mmsis.filter((m) => MMSI_RE.test(m)))).slice(0, 40);
  if (cleanMmsis.length === 0) return {};

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 9_000);
    const onAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timeoutId);
        return {};
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }

    try {
      const url = `${FLIGHT_API_ORIGIN}/api/rigs?mmsis=${encodeURIComponent(cleanMmsis.join(','))}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) return {};
      const data = await res.json();
      const rawPositions = data?.positions;
      if (!rawPositions || typeof rawPositions !== 'object') return {};

      const valid: Record<string, LiveRigPosition> = {};
      for (const mmsi of cleanMmsis) {
        const entry = rawPositions[mmsi];
        if (!entry || typeof entry !== 'object') continue;
        if (!isValidNorthSeaRigCoord(entry.lat, entry.lon)) continue;
        const updatedAt =
          typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt)
            ? entry.updatedAt
            : Date.now();
        valid[mmsi] = {
          lat: Number(entry.lat.toFixed(4)),
          lon: Number(entry.lon.toFixed(4)),
          updatedAt,
          source: typeof entry.source === 'string' && entry.source ? entry.source : 'Live AIS',
          ...(typeof entry.sog === 'number' && Number.isFinite(entry.sog) ? { sog: entry.sog } : {}),
          ...(typeof entry.cog === 'number' && Number.isFinite(entry.cog) ? { cog: entry.cog } : {}),
        };
      }
      return valid;
    } finally {
      clearTimeout(timeoutId);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  } catch {
    return {};
  }
}

export function buildMarineTrafficUrl(mmsi?: string): string | null {
  if (!mmsi || !MMSI_RE.test(mmsi)) return null;
  return `https://www.marinetraffic.com/en/ais/details/ships/mmsi:${mmsi}`;
}

export function buildVesselFinderUrl(imo?: string): string | null {
  if (!imo || !/^\d{7}$/.test(imo)) return null;
  return `https://www.vesselfinder.com/vessels/details/${imo}`;
}

export const KINGFISHER_RIG_MOVES_URL = 'https://kingfisherbulletin.org/';
