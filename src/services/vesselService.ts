import { FLIGHT_API_ORIGIN } from './apiOrigin';

export interface NearbyVessel {
  mmsi: string;
  name: string;
  role: 'ERRV / Standby' | 'Offshore Supply' | 'Work / Crew' | 'Tanker' | 'Cargo' | 'Vessel';
  lat: number;
  lon: number;
  sogKts: number | null;
  cogDeg: number | null;
  headingDeg: number | null;
  updatedAt: number;
  source: string;
}

export interface NearbyVesselsResult {
  configured: boolean;
  sources: string[];
  vessels: NearbyVessel[];
}

const MMSI_RE = /^\d{9}$/;

/**
 * Fetches live AIS vessels (ERRVs, offshore supply vessels, workboats, tankers) around an offshore
 * facility from the ChopperCheck relay (/api/vessels, backed by BarentsWatch & AISStream).
 */
export async function fetchNearbyVessels(
  lat: number,
  lon: number,
  signal?: AbortSignal
): Promise<NearbyVesselsResult> {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 48 || lat > 70 || lon < -12 || lon > 15) {
    return { configured: false, sources: [], vessels: [] };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9_000);
    const onAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) {
        clearTimeout(timer);
        return { configured: false, sources: [], vessels: [] };
      }
      signal.addEventListener('abort', onAbort, { once: true });
    }
    try {
      const url = `${FLIGHT_API_ORIGIN}/api/vessels?lat=${lat.toFixed(3)}&lon=${lon.toFixed(3)}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) return { configured: false, sources: [], vessels: [] };
      const data = await res.json();
      const raw = Array.isArray(data?.vessels) ? data.vessels : [];
      const vessels: NearbyVessel[] = raw.filter(
        (v: any) =>
          v &&
          typeof v.mmsi === 'string' &&
          MMSI_RE.test(v.mmsi) &&
          typeof v.lat === 'number' &&
          typeof v.lon === 'number' &&
          Number.isFinite(v.lat) &&
          Number.isFinite(v.lon)
      );
      return {
        configured: Boolean(data?.configured),
        sources: Array.isArray(data?.sources) ? data.sources : [],
        vessels,
      };
    } finally {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', onAbort);
    }
  } catch {
    return { configured: false, sources: [], vessels: [] };
  }
}
