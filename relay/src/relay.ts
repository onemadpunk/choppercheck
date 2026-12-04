/**
 * ChopperCheck flight relay. Same API as the old relay so the site needs no other change:
 *   GET /api/flights?regions=<north-sea|uk-ireland|south-uk|norway-central>
 *   GET /api/schedules?operator=<Bristow|OHS|NHV|Sumburgh Airport>&base=<ICAO>&date=<YYYY-MM-DD>
 *   GET /api/weather?lat=<lat>&lon=<lon>&icao=<ICAO>
 *   GET /api/rigs?mmsis=<comma-separated 9-digit MMSIs>  (cached 30 min; optional free BarentsWatch + AISStream AIS)
 *   GET /api/vessels?lat=<lat>&lon=<lon>  (cached 5 min; nearby ERRV / supply vessels via BarentsWatch + AISStream)
 *   GET /api/buoys  (cached 15 min; live UK Met Office / WMO offshore platform AWS & buoy observations)
 *   GET /api/om/<forecast|marine|elevation>?<Open-Meteo query>  (shared, cached Open-Meteo pass-through)
 * Aircraft sources are pooled. Production routes collection through one FlightPool Durable Object;
 * edge caches serve its recent answers without multiplying upstream requests across visitors.
 */

import { scheduleSupported, validScheduleDate } from './schedules';
import { airplanesSharedEnabled } from './airplanesShared';
import { supportsScheduleDate, type ScheduleSource } from '../../src/types/schedules';

export interface Env {
  AIRPLANES_SHARED_PERMISSION?: 'confirmed';
  AIRPLANES_DAILY_REQUEST_LIMIT?: string;
  AIRPLANES_MIN_INTERVAL_SECONDS?: string;
  SUPPLEMENTAL_FEED_PUBLIC_KEY?: string;
  FLYITALY_API_KEY?: string;
  ADSB_LOL_API_KEY?: string;
  RADIXWAVE_API_KEY?: string;
  RADIXWAVE_TRANSPORT?: 'cloud' | 'pi';
  RADIXWAVE_TRIAL_START?: string;
  RADIXWAVE_TRIAL_UNTIL?: string;
  BARENTSWATCH_CLIENT_ID?: string;
  BARENTSWATCH_CLIENT_SECRET?: string;
  AISSTREAM_API_KEY?: string;
  FLIGHT_POOL?: { idFromName(name: string): unknown; get(id: unknown): { fetch(request: Request): Promise<Response> } };
}

export interface CacheLike {
  match(key: string): Promise<Response | undefined>;
  put(key: string, response: Response): Promise<void>;
}

export interface Deps {
  fetch: typeof fetch; cache?: CacheLike; now?: () => number;
  flightState?: FlightSourceState;
  beforeSourceRequest?(source: string): Promise<void>;
  collectFlights?(region: string): Promise<Response>;
  flightHealth?(): Promise<unknown>;
  collectSchedule?(query: string): Promise<Response>;
}

export const REGIONS: Record<string, { lat: number; lon: number; radiusNm: number }> = {
  'north-sea': { lat: 58.7, lon: -0.5, radiusNm: 250 },
  'uk-ireland': { lat: 54.2, lon: -5.8, radiusNm: 250 },
  'south-uk': { lat: 51.2, lon: -1.5, radiusNm: 250 },
  'norway-central': { lat: 65.4, lon: 7.5, radiusNm: 250 },
};

export interface Source {
  id: string;
  attribution: string;
  url(lat: number, lon: number, nm: number): string;
  headers?(env: Env): Record<string, string> | null; // null = source not configured, skip it
}

export const SOURCES: Source[] = [
  { id: 'adsb.fi', attribution: 'adsb.fi (https://adsb.fi/)',
    url: (lat, lon, nm) => `https://opendata.adsb.fi/api/v3/lat/${lat}/lon/${lon}/dist/${nm}` },
  { id: 'airplanes.live', attribution: 'airplanes.live (https://airplanes.live/)',
    url: (lat, lon, nm) => `https://api.airplanes.live/v2/point/${lat}/${lon}/${nm}` },
  { id: 'flyitalyadsb', attribution: 'Flight data: FlyItalyADSB (flyitalyadsb.com), CC BY-SA 4.0',
    url: (lat, lon, nm) => `https://api.flyitalyadsb.com/api/aircraft/v2/lat/${lat}/lon/${lon}/dist/${nm}/`,
    headers: env => env.FLYITALY_API_KEY ? { 'X-Api-Key': env.FLYITALY_API_KEY } : null },
  { id: 'adsb.lol', attribution: 'adsb.lol (https://www.adsb.lol/), ODbL 1.0',
    url: (lat, lon, nm) => `https://api.adsb.lol/v2/point/${lat}/${lon}/${nm}`,
    // Without a key adsb.lol allows 500 requests/day per IP, shared by everything on Cloudflare's IPs; a feeder key allows 7,200/day.
    headers: (env): Record<string, string> => env.ADSB_LOL_API_KEY ? { 'x-api-key': env.ADSB_LOL_API_KEY } : {} },
];

export const MAX_SNAPSHOT_AGE_MS = 45_000;
const FLIGHT_CACHE_S = 5;
const WEATHER_CACHE_S = 300;
const RIGS_CACHE_S = 1800;
const VESSELS_CACHE_S = 300;
const BUOYS_CACHE_S = 900;
const DEFAULT_COOLDOWN_MS = 60_000;
const UPSTREAM_TIMEOUT_MS = 8_000;

/** Per-instance cooldowns after a provider says "slow down" or fails. */
const cooldownUntil = new Map<string, number>();
let barentsWatchTokenCache: { token: string; expiresAt: number } | null = null;
export const resetCooldowns = () => {
  cooldownUntil.clear();
  lastOutcome.clear();
  defaultFlightState.cooldowns.clear();
  defaultFlightState.outcomes.clear();
  defaultFlightState.slowCache.clear();
  clearMemoryCache();
  barentsWatchTokenCache = null;
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Expose-Headers': 'Retry-After',
};

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS, ...extra } });

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Same server-side filtering as the old relay: real positions only, no towers/ground vehicles, no stale positions. */
export function filterAircraft(ac: any[]): any[] {
  return ac.filter(a => a && finite(a.lat) && finite(a.lon) && !String(a.category || '').startsWith('C') &&
    a.t !== 'TWR' && !(finite(a.seen_pos) && a.seen_pos > 120));
}

async function fetchWithTimeout(deps: Deps, url: string, headers: Record<string, string> = {}) {
  return deps.fetch(url, { headers: { Accept: 'application/json', 'User-Agent': 'ChopperCheck relay (choppercheck.com)', ...headers },
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
}

function retryAfterMs(response: Response): number {
  const seconds = Number(response.headers.get('Retry-After'));
  return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 3600) * 1000 : DEFAULT_COOLDOWN_MS;
}

/** Last result from each source, shown on /health so a blocked or failing source is visible. */
const lastOutcome = new Map<string, { result: string; at: string }>();
export const sourceStatus = () => Object.fromEntries([...lastOutcome, ...defaultFlightState.outcomes]);

/** Budgets adapt to the configured region count rather than assuming three forever. */
const sourceMinGap = (source: string, env: Env, state: FlightSourceState) => {
  const count = Object.keys(REGIONS).length;
  if (source === 'adsb.lol') return env.ADSB_LOL_API_KEY
    ? Math.ceil(86400 * count / 6500 / 10) * 10_000
    : Math.ceil(86400 * count / 450 / 60) * 60_000;
  if (source === 'flyitalyadsb') {
    const quota = state.outcomes.get(source)?.quota;
    return Number(quota?.['X-FIA-Limit-Per-Min']) >= 12 * count &&
      Number(quota?.['X-FIA-Quota-Month']) >= 86400 * 31 * count / 5 ? 0 : count * 10_000;
  }
  return 0;
};
export type Snapshot = { ac: any[]; now: number; total: number; source: string; attribution: string; collectedAt?: number };
type SourceOutcome = { result: string; at: string; quota?: Record<string, string> };
export interface FlightSourceState {
  cooldowns: Map<string, number>;
  outcomes: Map<string, SourceOutcome>;
  slowCache: Map<string, { at: number; snap: Snapshot }>;
}
export const createFlightSourceState = (): FlightSourceState => ({ cooldowns: new Map(), outcomes: new Map(), slowCache: new Map() });
const defaultFlightState = createFlightSourceState();

export function serializeFlightSourceState(state: FlightSourceState) {
  return { cooldowns: [...state.cooldowns], outcomes: [...state.outcomes], slowCache: [...state.slowCache] };
}
export function restoreFlightSourceState(data: ReturnType<typeof serializeFlightSourceState>): FlightSourceState {
  return { cooldowns: new Map(data.cooldowns), outcomes: new Map(data.outcomes), slowCache: new Map(data.slowCache) };
}

async function trySource(source: Source, regionId: string, env: Env, deps: Deps, now: number): Promise<Snapshot | null> {
  if (source.id === 'airplanes.live' && airplanesSharedEnabled(env)) return null;
  const region = REGIONS[regionId];
  const state = deps.flightState ?? defaultFlightState;
  let quota: Record<string, string> | undefined = state.outcomes.get(source.id)?.quota;
  const note = (result: string) => state.outcomes.set(source.id, { result, at: new Date(now).toISOString(), ...(quota ? { quota } : {}) });
  if ((state.cooldowns.get(source.id) ?? 0) > now) return null;
  const headers = source.headers ? source.headers(env) : {};
  if (headers === null) { note('not configured'); return null; }
  try {
    await deps.beforeSourceRequest?.(source.id);
    if ((state.cooldowns.get(source.id) ?? 0) > (deps.now ?? Date.now)()) return null;
    const response = await fetchWithTimeout(deps, source.url(region.lat, region.lon, region.radiusNm), headers);
    if (source.id === 'flyitalyadsb') {
      quota = Object.fromEntries(['X-FIA-Plan', 'X-FIA-Limit-Per-Min', 'X-FIA-Quota-Month', 'X-FIA-Used-Month']
        .flatMap(name => { const value = response.headers.get(name); return value === null ? [] : [[name, value]]; }));
    }
    if (response.status === 429 || response.status >= 500 || response.status === 401 || response.status === 403) {
      state.cooldowns.set(source.id, now + retryAfterMs(response));
      note('HTTP ' + response.status); return null;
    }
    if (!response.ok) { note('HTTP ' + response.status); return null; }
    const data: any = await response.json();
    const list = Array.isArray(data?.ac) ? data.ac : Array.isArray(data?.aircraft) ? data.aircraft : null;
    const providerTime = finite(data?.now) ? (data.now < 1e12 ? data.now * 1000 : data.now) : null;
    if (!list || providerTime === null || now - providerTime > MAX_SNAPSHOT_AGE_MS || providerTime > now + 30_000) {
      note('stale or invalid snapshot'); return null;
    }
    const ac = filterAircraft(list);
    note('ok, ' + ac.length + ' aircraft');
    return { ac, now: providerTime, total: ac.length, source: source.id, attribution: source.attribution };
  } catch (error) {
    state.cooldowns.set(source.id, now + 15_000);
    note('network error: ' + String((error as Error)?.name || error));
    return null;
  }
}

/**
 * Asks every source at once and returns all fresh answers together as separate feeds (each keeps its own
 * timestamp and credit). The site merges them by aircraft, keeping the freshest position, so an aircraft heard
 * by any one network is shown. Sources in cooldown, unconfigured or rate-limited are simply left out.
 */
export async function fetchRegion(regionId: string, env: Env, deps: Deps) {
  const now = (deps.now ?? Date.now)();
  const state = deps.flightState ?? defaultFlightState;
  const snaps = (await Promise.all(SOURCES.map(async source => {
    const minGap = sourceMinGap(source.id, env, state);
    if (minGap) {
      const key = source.id + '|' + regionId;
      const prior = state.slowCache.get(key);
      if (prior && now - prior.at < minGap) return now - prior.snap.now <= MAX_SNAPSHOT_AGE_MS ? prior.snap : null;
      const snap = await trySource(source, regionId, env, deps, now);
      state.slowCache.set(key, { at: now, snap: snap ?? { ac: [], now: 0, total: 0, source: source.id, attribution: '' } });
      return snap;
    }
    return trySource(source, regionId, env, deps, now);
  }))).filter((x): x is Snapshot => x !== null && x.now > 0);
  if (!snaps.length) return null;
  const freshest = Math.max(...snaps.map(s => s.now));
  const unavailableSources = SOURCES.filter(source => (!source.headers || source.headers(env) !== null) &&
    !snaps.some(snap => snap.source === source.id)).map(source => source.id);
  return { ac: [], now: freshest, total: snaps.reduce((n, s) => n + s.total, 0),
    source: snaps.map(s => s.source).join(' + '), attribution: snaps.map(s => s.attribution).join(' · '),
    feeds: snaps, region: regionId, feedAvailable: true, partial: unavailableSources.length > 0, unavailableSources };
}

/**
 * Bounded per-instance copy of completed answers. Cache API storage is per data centre, not a global quota
 * coordinator; aircraft collection is coordinated separately by FlightPool.
 */
const memory = new Map<string, { body: string; status: number; headers: [string, string][]; expires: number }>();
const pendingCache = new Map<string, Promise<Response>>();
const MEMORY_MAX_BYTES = 40_000_000;
let memoryBytes = 0;
export const clearMemoryCache = () => { memory.clear(); memoryBytes = 0; };

function remember(key: string, body: string, response: Response, ttlS: number, now: number) {
  const old = memory.get(key);
  if (old) { memoryBytes -= old.body.length; memory.delete(key); }
  if (body.length > MEMORY_MAX_BYTES / 4) return;
  memory.set(key, { body, status: response.status, headers: [...response.headers], expires: now + ttlS * 1000 });
  memoryBytes += body.length;
  for (const [k, v] of memory) {
    if (memoryBytes <= MEMORY_MAX_BYTES && v.expires > now) continue;
    memory.delete(k); memoryBytes -= v.body.length;
    if (memoryBytes <= MEMORY_MAX_BYTES) break;
  }
}

async function cached(deps: Deps, key: string, ttlS: number, build: () => Promise<Response>): Promise<Response> {
  const now = (deps.now ?? Date.now)();
  const mem = memory.get(key);
  if (mem && mem.expires > now) return new Response(mem.body, { status: mem.status, headers: mem.headers });
  let pending = pendingCache.get(key);
  if (!pending) {
    pending = (async () => {
      if (deps.cache) {
        const hit = await deps.cache.match(key);
        if (hit) return hit;
      }
      const response = await build();
      if (!response.ok) return response;
      const body = await response.text();
      const headers = new Headers(response.headers);
      const upstreamTtl = response.headers.get('Cache-Control')?.match(/(?:^|,)\s*max-age=(\d+)/)?.[1];
      const remainingTtl = upstreamTtl === undefined ? ttlS : Math.min(ttlS, Number(upstreamTtl));
      headers.set('Cache-Control', `public, max-age=${remainingTtl}`);
      const result = new Response(body, { status: response.status, headers });
      remember(key, body, result, remainingTtl, (deps.now ?? Date.now)());
      // A cache-store failure must not discard a successfully collected feed.
      try { await deps.cache?.put(key, result.clone()); } catch { /* memory still serves the answer */ }
      return result;
    })();
    pendingCache.set(key, pending);
  }
  try { return (await pending).clone(); }
  finally { if (pendingCache.get(key) === pending) pendingCache.delete(key); }
}

/**
 * Open-Meteo limits each IP address (600 weighted calls a minute, 10,000 a day). A whole rig often shares one
 * internet address, and the map grid alone weighs about 300 calls, so crews ran out and weather went blank.
 * The relay fetches each forecast once and serves it to everyone from Cloudflare's cache for 10 minutes.
 */
export const OPEN_METEO_ROUTES: Record<string, string> = {
  '/api/om/forecast': 'https://api.open-meteo.com/v1/forecast',
  '/api/om/marine': 'https://marine-api.open-meteo.com/v1/marine',
  '/api/om/elevation': 'https://api.open-meteo.com/v1/elevation',
};
const OPEN_METEO_CACHE_S = 600;
const OPEN_METEO_MAX_QUERY = 6000;

export async function handleOpenMeteo(url: URL, deps: Deps): Promise<Response> {
  const upstreamBase = OPEN_METEO_ROUTES[url.pathname];
  if (!upstreamBase) return json({ error: 'Not found' }, 404);
  if (!url.search || url.search.length > OPEN_METEO_MAX_QUERY) return json({ error: 'Bad query' }, 400);
  const host = new URL(upstreamBase).hostname;
  const now = (deps.now ?? Date.now)();
  return cached(deps, `https://relay.cache/om${url.pathname}${url.search}`, OPEN_METEO_CACHE_S, async () => {
    // Reuse valid cached weather even when a different forecast triggered the provider cooldown.
    if ((cooldownUntil.get(host) ?? 0) > (deps.now ?? Date.now)()) return json({ error: 'busy' }, 503, { 'Retry-After': '60' });
    try {
      const response = await deps.fetch(upstreamBase + url.search, {
        headers: { Accept: 'application/json', 'User-Agent': 'ChopperCheck relay (choppercheck.com)' },
        signal: AbortSignal.timeout(15_000),
      });
      if (response.status === 429) {
        cooldownUntil.set(host, now + retryAfterMs(response));
        return json({ error: 'busy' }, 503, { 'Retry-After': '60' });
      }
      const body = await response.text();
      return new Response(body, { status: response.status, headers: { 'Content-Type': 'application/json', ...CORS } });
    } catch {
      return json({ error: 'upstream unavailable' }, 502);
    }
  });
}

async function getJson(deps: Deps, url: string): Promise<any> {
  try {
    const response = await fetchWithTimeout(deps, url);
    return response.ok ? await response.json() : null;
  } catch { return null; }
}

export async function handleWeather(params: URLSearchParams, deps: Deps): Promise<Response> {
  const lat = Number(params.get('lat')), lon = Number(params.get('lon'));
  const icao = (params.get('icao') || '').toUpperCase();
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (icao && !/^[A-Z]{4}$/.test(icao)))
    return json({ error: 'Use lat, lon and an optional 4-letter ICAO code' }, 400);
  const la = lat.toFixed(2), lo = lon.toFixed(2);
  const [weather, marine, metar] = await Promise.all([
    getJson(deps, `https://api.open-meteo.com/v1/forecast?latitude=${la}&longitude=${lo}&current=temperature_2m,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,visibility&wind_speed_unit=kn&timeformat=unixtime`),
    getJson(deps, `https://marine-api.open-meteo.com/v1/marine?latitude=${la}&longitude=${lo}&current=wave_height,wave_period&timeformat=unixtime`),
    icao ? getJson(deps, `https://aviationweather.gov/api/data/metar?ids=${icao}&format=json&taf=true`) : Promise.resolve([]),
  ]);
  return json({ weather, marine, metar: Array.isArray(metar) ? metar : [] });
}

export interface RigPositionFix {
  lat: number;
  lon: number;
  updatedAt: number;
  source: string;
  sog?: number;
  cog?: number;
}

const MMSI_REGEX = /^\d{9}$/;
const MAX_RIG_MMSIS = 40;
const RIG_BOUNDS = { minLat: 48, maxLat: 70, minLon: -12, maxLon: 15 };

function inRigBounds(lat: unknown, lon: unknown): lat is number {
  return (
    finite(lat) &&
    finite(lon) &&
    lat >= RIG_BOUNDS.minLat &&
    lat <= RIG_BOUNDS.maxLat &&
    lon >= RIG_BOUNDS.minLon &&
    lon <= RIG_BOUNDS.maxLon
  );
}

async function getBarentsWatchToken(env: Env, deps: Deps, now: number): Promise<string | null> {
  if (!env.BARENTSWATCH_CLIENT_ID || !env.BARENTSWATCH_CLIENT_SECRET) return null;
  if (barentsWatchTokenCache && barentsWatchTokenCache.expiresAt > now + 60_000) {
    return barentsWatchTokenCache.token;
  }
  try {
    const body = new URLSearchParams({
      client_id: env.BARENTSWATCH_CLIENT_ID,
      client_secret: env.BARENTSWATCH_CLIENT_SECRET,
      scope: 'ais',
      grant_type: 'client_credentials',
    });
    const res = await deps.fetch('https://id.barentswatch.no/connect/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        'User-Agent': 'ChopperCheck relay (choppercheck.com)',
      },
      body: body.toString(),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) {
      lastOutcome.set('barentswatch-ais', { result: `token HTTP ${res.status}`, at: new Date(now).toISOString() });
      return null;
    }
    const data: any = await res.json();
    if (typeof data?.access_token !== 'string' || !data.access_token) return null;
    const expiresInS = finite(data?.expires_in) && data.expires_in > 120 ? data.expires_in : 3600;
    barentsWatchTokenCache = { token: data.access_token, expiresAt: now + expiresInS * 1000 };
    return data.access_token;
  } catch (error) {
    lastOutcome.set('barentswatch-ais', {
      result: 'token network error: ' + String((error as Error)?.name || error),
      at: new Date(now).toISOString(),
    });
    return null;
  }
}

async function fetchBarentsWatchPositions(
  mmsis: string[],
  env: Env,
  deps: Deps,
  now: number
): Promise<Record<string, RigPositionFix>> {
  const token = await getBarentsWatchToken(env, deps, now);
  if (!token) return {};
  try {
    const res = await deps.fetch('https://live.ais.barentswatch.no/v1/latest/combined', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'ChopperCheck relay (choppercheck.com)',
      },
      body: JSON.stringify({ mmsi: mmsis.map(Number) }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) {
      if (res.status === 401) barentsWatchTokenCache = null;
      lastOutcome.set('barentswatch-ais', { result: `HTTP ${res.status}`, at: new Date(now).toISOString() });
      return {};
    }
    const rows: any = await res.json();
    if (!Array.isArray(rows)) return {};
    const out: Record<string, RigPositionFix> = {};
    for (const row of rows) {
      const mmsi = String(row?.mmsi ?? '');
      if (!MMSI_REGEX.test(mmsi)) continue;
      const lat = typeof row?.latitude === 'number' ? row.latitude : row?.lat;
      const lon = typeof row?.longitude === 'number' ? row.longitude : row?.lon;
      if (!inRigBounds(lat, lon)) continue;
      const parsedTime = typeof row?.msgtime === 'string' ? Date.parse(row.msgtime) : NaN;
      const updatedAt = Number.isFinite(parsedTime) ? parsedTime : now;
      out[mmsi] = {
        lat: Number(lat.toFixed(5)),
        lon: Number(lon.toFixed(5)),
        updatedAt,
        source: 'BarentsWatch AIS',
        ...(finite(row?.speedOverGround) ? { sog: row.speedOverGround } : finite(row?.sog) ? { sog: row.sog } : {}),
        ...(finite(row?.courseOverGround) ? { cog: row.courseOverGround } : finite(row?.cog) ? { cog: row.cog } : {}),
      };
    }
    lastOutcome.set('barentswatch-ais', {
      result: `ok, ${Object.keys(out).length}/${mmsis.length} rigs`,
      at: new Date(now).toISOString(),
    });
    return out;
  } catch (error) {
    lastOutcome.set('barentswatch-ais', {
      result: 'network error: ' + String((error as Error)?.name || error),
      at: new Date(now).toISOString(),
    });
    return {};
  }
}

async function fetchAisStreamPositions(
  mmsis: string[],
  apiKey: string,
  now: number
): Promise<Record<string, RigPositionFix>> {
  if (!mmsis.length || typeof WebSocket !== 'function') return {};
  const wanted = new Set(mmsis);
  const out: Record<string, RigPositionFix> = {};
  return new Promise((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // ignore close errors
      }
      lastOutcome.set('aisstream', {
        result: `ok, ${Object.keys(out).length}/${mmsis.length} rigs`,
        at: new Date(now).toISOString(),
      });
      resolve(out);
    };
    const timer = setTimeout(finish, 4_500);
    try {
      ws = new WebSocket('wss://stream.aisstream.io/v0/stream');
      ws.addEventListener('open', () => {
        try {
          ws?.send(
            JSON.stringify({
              APIKey: apiKey,
              BoundingBoxes: [[[50, -10], [66, 10]]],
              FiltersShipMMSI: mmsis,
              FilterMessageTypes: ['PositionReport'],
            })
          );
        } catch {
          finish();
        }
      });
      ws.addEventListener('message', (event: MessageEvent) => {
        try {
          const text = typeof event.data === 'string' ? event.data : String(event.data);
          const msg = JSON.parse(text);
          const meta = msg?.MetaData;
          const pos = msg?.Message?.PositionReport;
          const mmsi = String(meta?.MMSI ?? pos?.UserID ?? '');
          if (!wanted.has(mmsi)) return;
          const lat = typeof pos?.Latitude === 'number' ? pos.Latitude : meta?.latitude;
          const lon = typeof pos?.Longitude === 'number' ? pos.Longitude : meta?.longitude;
          if (!inRigBounds(lat, lon)) return;
          const parsedTime = typeof meta?.time_utc === 'string' ? Date.parse(meta.time_utc) : NaN;
          out[mmsi] = {
            lat: Number(lat.toFixed(5)),
            lon: Number(lon.toFixed(5)),
            updatedAt: Number.isFinite(parsedTime) ? parsedTime : now,
            source: 'AISStream AIS',
            ...(finite(pos?.Sog) ? { sog: pos.Sog } : {}),
            ...(finite(pos?.Cog) ? { cog: pos.Cog } : {}),
          };
          if (Object.keys(out).length >= wanted.size) finish();
        } catch {
          // ignore malformed messages
        }
      });
      ws.addEventListener('error', finish);
      ws.addEventListener('close', finish);
    } catch {
      finish();
    }
  });
}

export async function handleRigs(params: URLSearchParams, env: Env, deps: Deps): Promise<Response> {
  const raw = (params.get('mmsis') || '').trim();
  if (!raw) return json({ error: 'Provide mmsis=<9-digit MMSI list>' }, 400);
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0 || parts.length > MAX_RIG_MMSIS || parts.some((p) => !MMSI_REGEX.test(p))) {
    return json({ error: `Provide 1-${MAX_RIG_MMSIS} comma-separated 9-digit MMSIs` }, 400);
  }
  const mmsis = Array.from(new Set(parts)).sort();
  const hasBarentsWatch = Boolean(env.BARENTSWATCH_CLIENT_ID && env.BARENTSWATCH_CLIENT_SECRET);
  const hasAisStream = Boolean(env.AISSTREAM_API_KEY);
  const configured = hasBarentsWatch || hasAisStream;
  if (!configured) {
    return json({ ok: true, configured: false, sources: [], positions: {} });
  }

  const now = (deps.now ?? Date.now)();
  const positions: Record<string, RigPositionFix> = {};
  const sources: string[] = [];

  if (hasBarentsWatch) {
    sources.push('BarentsWatch AIS');
    Object.assign(positions, await fetchBarentsWatchPositions(mmsis, env, deps, now));
  }

  const remaining = mmsis.filter((m) => !positions[m]);
  if (hasAisStream && remaining.length > 0 && env.AISSTREAM_API_KEY) {
    sources.push('AISStream AIS');
    Object.assign(positions, await fetchAisStreamPositions(remaining, env.AISSTREAM_API_KEY, now));
  }

  return json({ ok: true, configured: true, sources, positions });
}

export interface OffshoreBuoyObs {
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

const KNOWN_UK_NDBC_STATIONS: Record<string, string> = {
  '63115': 'Magnus AWS (NNS)',
  '63110': 'Beryl A AWS (NNS)',
  '64046': 'K7 Buoy (West of Shetland)',
  '64045': 'K5 Buoy (North Atlantic)',
  '62130': 'Brae A AWS (CNS)',
  '62146': 'Lomond AWS (CNS)',
  '62164': 'Anasuria AWS (CNS)',
  '62114': 'Tartan A AWS (Moray)',
  '62127': 'Cleeton AWS (SNS)',
  '62165': 'Ravenspurn North AWS (SNS)',
  '62144': 'Clipper AWS (SNS)',
  '62145': 'Sean / North Sea AWS (SNS)',
  '62149': 'West Sole A AWS (SNS)',
  '62124': 'Conwy AWS (Liverpool Bay)',
  '62121': 'Carrack AWS (SNS)',
  '62148': 'Barque AWS (SNS)',
  '62107': 'Sevenstones Lightship',
  '62103': 'Channel Lightship',
  '62105': 'K4 Buoy (Atlantic)',
  '62170': 'F3 Light Vessel',
  '62304': 'Sandettie Lightship',
  '62305': 'Greenwich Lightship',
  '62050': 'Plymouth Marine Buoy',
  '62030': 'Eddystone Buoy',
};

function parseNdbcNum(tok: string | undefined): number | null {
  if (!tok || tok === 'MM') return null;
  const n = Number(tok);
  return Number.isFinite(n) ? n : null;
}

export function parseNdbcOffshoreBuoys(text: string): OffshoreBuoyObs[] {
  const lines = text.split('\n');
  const stations: OffshoreBuoyObs[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const p = line.split(/\s+/);
    if (p.length < 20) continue;
    const id = p[0];
    const lat = Number(p[1]);
    const lon = Number(p[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < 49 || lat > 67 || lon < -12 || lon > 10) {
      continue;
    }
    const year = Number(p[3]), month = Number(p[4]), day = Number(p[5]), hour = Number(p[6]), min = Number(p[7]);
    const observedAt = Date.UTC(year, month - 1, day, hour, min);
    if (!Number.isFinite(observedAt)) continue;

    const windDirDeg = parseNdbcNum(p[8]);
    const wspdMs = parseNdbcNum(p[9]);
    const gstMs = parseNdbcNum(p[10]);
    const waveHeightM = parseNdbcNum(p[11]);
    const dpd = parseNdbcNum(p[12]);
    const apd = parseNdbcNum(p[13]);
    const pressureHpa = parseNdbcNum(p[15]);
    const airTempC = parseNdbcNum(p[17]);
    const seaTempC = parseNdbcNum(p[18]);
    const visibilityNm = parseNdbcNum(p[20]);

    // Only keep stations reporting at least one marine/wind/wave measurement
    if (waveHeightM === null && wspdMs === null && pressureHpa === null) continue;

    stations.push({
      id,
      name: KNOWN_UK_NDBC_STATIONS[id] || `WMO Marine ${id}`,
      lat: Number(lat.toFixed(4)),
      lon: Number(lon.toFixed(4)),
      observedAt,
      windDirDeg: windDirDeg !== null ? Math.round(windDirDeg) : null,
      windSpeedKts: wspdMs !== null ? Math.round(wspdMs * 1.94384) : null,
      windGustKts: gstMs !== null ? Math.round(gstMs * 1.94384) : null,
      waveHeightM: waveHeightM !== null ? Number(waveHeightM.toFixed(1)) : null,
      wavePeriodSec: dpd !== null ? Math.round(dpd) : apd !== null ? Math.round(apd) : null,
      pressureHpa: pressureHpa !== null ? Number(pressureHpa.toFixed(1)) : null,
      airTempC: airTempC !== null ? Number(airTempC.toFixed(1)) : null,
      seaTempC: seaTempC !== null ? Number(seaTempC.toFixed(1)) : null,
      visibilityNm: visibilityNm !== null ? Number(visibilityNm.toFixed(1)) : null,
    });
  }
  return stations;
}

export async function handleBuoys(deps: Deps): Promise<Response> {
  const now = (deps.now ?? Date.now)();
  try {
    const res = await deps.fetch('https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt', {
      headers: { Accept: 'text/plain', 'User-Agent': 'ChopperCheck relay (choppercheck.com)' },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) {
      lastOutcome.set('ndbc-buoys', { result: `HTTP ${res.status}`, at: new Date(now).toISOString() });
      return json({ ok: false, error: 'Buoy feed unavailable', stations: [] }, 502);
    }
    const text = await res.text();
    const stations = parseNdbcOffshoreBuoys(text);
    lastOutcome.set('ndbc-buoys', { result: `ok, ${stations.length} stations`, at: new Date(now).toISOString() });
    return json({ ok: true, updatedAt: now, source: 'UK Met Office / WMO GTS via NOAA NDBC', stations });
  } catch (error) {
    lastOutcome.set('ndbc-buoys', {
      result: 'network error: ' + String((error as Error)?.name || error),
      at: new Date(now).toISOString(),
    });
    return json({ ok: false, error: 'Buoy feed unavailable', stations: [] }, 502);
  }
}

export interface NearbyVesselFix {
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

function classifyVesselRole(name: string, shipType?: number): NearbyVesselFix['role'] {
  const upper = name.toUpperCase();
  if (
    /\b(ERRV|STANDBY|RESCUE|GUARDIAN|SENTINEL|PROTECTOR|VOS\s|GRAMPIAN|EREV|PUTFORD|NOR\s)\b/.test(upper) ||
    shipType === 51
  ) {
    return 'ERRV / Standby';
  }
  if (
    /\b(SUPPLY|TIDE|STAR|EXPLORER|PIONEER|PACIFIC|OLYMPIC|ISLAND|REM\s|NORMAND|SIEM|SKANDI|HAVILA|BOURBON|MAERSK|FAR\s|SOLSTAD|TROM|EDDA)\b/.test(
      upper
    ) ||
    shipType === 52 ||
    shipType === 53 ||
    shipType === 50
  ) {
    return 'Offshore Supply';
  }
  if (shipType === 58 || shipType === 59 || /\b(CREW|CAT|WIND|SURVEY|DIVING|DSV)\b/.test(upper)) {
    return 'Work / Crew';
  }
  if (typeof shipType === 'number' && shipType >= 80 && shipType <= 89) return 'Tanker';
  if (typeof shipType === 'number' && shipType >= 70 && shipType <= 79) return 'Cargo';
  return 'Vessel';
}

function approxDistanceSq(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = lat1 - lat2;
  const dLon = (lon1 - lon2) * Math.cos((lat1 * Math.PI) / 180);
  return dLat * dLat + dLon * dLon;
}

async function fetchBarentsWatchAreaVessels(
  lat: number,
  lon: number,
  env: Env,
  deps: Deps,
  now: number
): Promise<NearbyVesselFix[]> {
  const token = await getBarentsWatchToken(env, deps, now);
  if (!token) return [];
  // ±0.08° lat (~17.8 km) × ±0.14° lon (~16.5 km at 58°N) ≈ 295 km² (safely under BarentsWatch's 500 km² limit)
  const minLat = Number((lat - 0.08).toFixed(4));
  const maxLat = Number((lat + 0.08).toFixed(4));
  const minLon = Number((lon - 0.14).toFixed(4));
  const maxLon = Number((lon + 0.14).toFixed(4));
  const geometry = {
    type: 'Polygon',
    coordinates: [
      [
        [minLon, minLat],
        [maxLon, minLat],
        [maxLon, maxLat],
        [minLon, maxLat],
        [minLon, minLat],
      ],
    ],
  };
  try {
    const res = await deps.fetch('https://live.ais.barentswatch.no/v1/latest/combined', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'ChopperCheck relay (choppercheck.com)',
      },
      body: JSON.stringify({ geometry }),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
    if (!res.ok) {
      if (res.status === 401) barentsWatchTokenCache = null;
      return [];
    }
    const rows: any = await res.json();
    if (!Array.isArray(rows)) return [];
    const vessels: NearbyVesselFix[] = [];
    for (const row of rows) {
      const mmsi = String(row?.mmsi ?? '');
      if (!MMSI_REGEX.test(mmsi)) continue;
      const vLat = typeof row?.latitude === 'number' ? row.latitude : row?.lat;
      const vLon = typeof row?.longitude === 'number' ? row.longitude : row?.lon;
      if (!inRigBounds(vLat, vLon)) continue;
      const rawName = typeof row?.name === 'string' ? row.name.trim().slice(0, 48) : '';
      const shipType = typeof row?.shipType === 'number' ? row.shipType : undefined;
      const parsedTime = typeof row?.msgtime === 'string' ? Date.parse(row.msgtime) : NaN;
      const sog = finite(row?.speedOverGround) ? row.speedOverGround : finite(row?.sog) ? row.sog : null;
      const cog = finite(row?.courseOverGround) ? row.courseOverGround : finite(row?.cog) ? row.cog : null;
      const hdg = finite(row?.trueHeading) && row.trueHeading <= 360 ? row.trueHeading : null;
      vessels.push({
        mmsi,
        name: rawName || `MMSI ${mmsi}`,
        role: classifyVesselRole(rawName, shipType),
        lat: Number(vLat.toFixed(5)),
        lon: Number(vLon.toFixed(5)),
        sogKts: sog !== null ? Number(sog.toFixed(1)) : null,
        cogDeg: cog !== null ? Math.round(cog) : null,
        headingDeg: hdg !== null ? Math.round(hdg) : null,
        updatedAt: Number.isFinite(parsedTime) ? parsedTime : now,
        source: 'BarentsWatch AIS',
      });
    }
    return vessels;
  } catch {
    return [];
  }
}

async function fetchAisStreamAreaVessels(
  lat: number,
  lon: number,
  apiKey: string,
  now: number
): Promise<NearbyVesselFix[]> {
  if (typeof WebSocket !== 'function') return [];
  const byMmsi = new Map<string, NearbyVesselFix>();
  return new Promise((resolve) => {
    let settled = false;
    let ws: WebSocket | null = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
      resolve(Array.from(byMmsi.values()));
    };
    const timer = setTimeout(finish, 4_500);
    try {
      ws = new WebSocket('wss://stream.aisstream.io/v0/stream');
      ws.addEventListener('open', () => {
        try {
          ws?.send(
            JSON.stringify({
              APIKey: apiKey,
              BoundingBoxes: [[[lat - 0.25, lon - 0.45], [lat + 0.25, lon + 0.45]]],
              FilterMessageTypes: ['PositionReport'],
            })
          );
        } catch {
          finish();
        }
      });
      ws.addEventListener('message', (event: MessageEvent) => {
        try {
          const text = typeof event.data === 'string' ? event.data : String(event.data);
          const msg = JSON.parse(text);
          const meta = msg?.MetaData;
          const pos = msg?.Message?.PositionReport;
          const mmsi = String(meta?.MMSI ?? pos?.UserID ?? '');
          if (!MMSI_REGEX.test(mmsi)) return;
          const vLat = typeof pos?.Latitude === 'number' ? pos.Latitude : meta?.latitude;
          const vLon = typeof pos?.Longitude === 'number' ? pos.Longitude : meta?.longitude;
          if (!inRigBounds(vLat, vLon)) return;
          const rawName = typeof meta?.ShipName === 'string' ? meta.ShipName.trim().slice(0, 48) : '';
          const parsedTime = typeof meta?.time_utc === 'string' ? Date.parse(meta.time_utc) : NaN;
          const hdg = finite(pos?.TrueHeading) && pos.TrueHeading <= 360 ? Math.round(pos.TrueHeading) : null;
          byMmsi.set(mmsi, {
            mmsi,
            name: rawName || `MMSI ${mmsi}`,
            role: classifyVesselRole(rawName),
            lat: Number(vLat.toFixed(5)),
            lon: Number(vLon.toFixed(5)),
            sogKts: finite(pos?.Sog) ? Number(pos.Sog.toFixed(1)) : null,
            cogDeg: finite(pos?.Cog) ? Math.round(pos.Cog) : null,
            headingDeg: hdg,
            updatedAt: Number.isFinite(parsedTime) ? parsedTime : now,
            source: 'AISStream AIS',
          });
          if (byMmsi.size >= 30) finish();
        } catch {
          // ignore malformed frames
        }
      });
      ws.addEventListener('error', finish);
      ws.addEventListener('close', finish);
    } catch {
      finish();
    }
  });
}

export async function handleVessels(params: URLSearchParams, env: Env, deps: Deps): Promise<Response> {
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  if (!inRigBounds(lat, lon)) {
    return json({ error: 'Provide lat (48..70) and lon (-12..15)' }, 400);
  }
  const hasBarentsWatch = Boolean(env.BARENTSWATCH_CLIENT_ID && env.BARENTSWATCH_CLIENT_SECRET);
  const hasAisStream = Boolean(env.AISSTREAM_API_KEY);
  if (!hasBarentsWatch && !hasAisStream) {
    return json({ ok: true, configured: false, sources: [], vessels: [] });
  }
  const now = (deps.now ?? Date.now)();
  const byMmsi = new Map<string, NearbyVesselFix>();
  const sources: string[] = [];

  if (hasBarentsWatch) {
    sources.push('BarentsWatch AIS');
    for (const v of await fetchBarentsWatchAreaVessels(lat, lon, env, deps, now)) {
      byMmsi.set(v.mmsi, v);
    }
  }
  if (hasAisStream && byMmsi.size < 10 && env.AISSTREAM_API_KEY) {
    sources.push('AISStream AIS');
    for (const v of await fetchAisStreamAreaVessels(lat, lon, env.AISSTREAM_API_KEY, now)) {
      if (!byMmsi.has(v.mmsi)) byMmsi.set(v.mmsi, v);
    }
  }

  const vessels = Array.from(byMmsi.values())
    .sort((a, b) => approxDistanceSq(lat, lon, a.lat, a.lon) - approxDistanceSq(lat, lon, b.lat, b.lon))
    .slice(0, 40);

  return json({ ok: true, configured: true, sources, updatedAt: now, vessels });
}

export async function handle(request: Request, env: Env, deps: Deps): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (request.method !== 'GET') return json({ error: 'GET only' }, 405);
  const url = new URL(request.url);
  if (url.pathname === '/' || url.pathname === '/health') return json({ ok: true, sources: SOURCES.map(s => s.id), lastResult: sourceStatus(), ...(deps.flightHealth ? { flightPool: await deps.flightHealth() } : {}) });
  if (url.pathname === '/api/flights') {
    const regionId = url.searchParams.get('regions') || '';
    if (!Object.hasOwn(REGIONS, regionId)) return json({ error: 'Ask for one region: ' + Object.keys(REGIONS).join(', ') }, 400);
    return cached(deps, `https://relay.cache/flights/${regionId}`, FLIGHT_CACHE_S, async () => {
      if (deps.collectFlights) return deps.collectFlights(regionId);
      const snapshot = await fetchRegion(regionId, env, deps);
      return snapshot ? json(snapshot) : json({ feedAvailable: false, retryAfterMs: 10_000 }, 503, { 'Retry-After': '10' });
    });
  }
  if (url.pathname === '/api/schedules') {
    const operator = url.searchParams.get('operator') as ScheduleSource;
    const base = url.searchParams.get('base') ?? '';
    const date = url.searchParams.get('date') ?? '';
    if (!scheduleSupported(operator, base) || !validScheduleDate(date, (deps.now ?? Date.now)()) || !supportsScheduleDate(operator, date, (deps.now ?? Date.now)()))
      return json({ error: 'Unsupported operator, base or date' }, 400);
    const query = new URLSearchParams({ operator, base, date }).toString();
    return cached(deps, 'https://relay.cache/schedules?' + query, 120, () => deps.collectSchedule
      ? deps.collectSchedule(query)
      : Promise.resolve(json({ error: 'Schedule coordinator unavailable' }, 503, { 'Retry-After': '60' })));
  }
  if (url.pathname === '/api/weather') {
    const p = url.searchParams;
    const key = `https://relay.cache/weather/${Number(p.get('lat')).toFixed(2)}/${Number(p.get('lon')).toFixed(2)}/${(p.get('icao') || '').toUpperCase()}`;
    return cached(deps, key, WEATHER_CACHE_S, () => handleWeather(p, deps));
  }
  if (url.pathname === '/api/rigs') {
    const raw = (url.searchParams.get('mmsis') || '').trim();
    const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0 || parts.length > MAX_RIG_MMSIS || parts.some((p) => !MMSI_REGEX.test(p))) {
      return json({ error: `Provide 1-${MAX_RIG_MMSIS} comma-separated 9-digit MMSIs` }, 400);
    }
    if (!(env.BARENTSWATCH_CLIENT_ID && env.BARENTSWATCH_CLIENT_SECRET) && !env.AISSTREAM_API_KEY) {
      return json({ ok: true, configured: false, sources: [], positions: {} });
    }
    const normalizedKey = Array.from(new Set(parts)).sort().join(',');
    return cached(deps, `https://relay.cache/rigs/${normalizedKey}`, RIGS_CACHE_S, () =>
      handleRigs(url.searchParams, env, deps)
    );
  }
  if (url.pathname === '/api/buoys') {
    return cached(deps, 'https://relay.cache/buoys/uk-north-sea', BUOYS_CACHE_S, () => handleBuoys(deps));
  }
  if (url.pathname === '/api/vessels') {
    const lat = Number(url.searchParams.get('lat'));
    const lon = Number(url.searchParams.get('lon'));
    if (!inRigBounds(lat, lon)) {
      return json({ error: 'Provide lat (48..70) and lon (-12..15)' }, 400);
    }
    if (!(env.BARENTSWATCH_CLIENT_ID && env.BARENTSWATCH_CLIENT_SECRET) && !env.AISSTREAM_API_KEY) {
      return json({ ok: true, configured: false, sources: [], vessels: [] });
    }
    const key = `https://relay.cache/vessels/${lat.toFixed(2)}/${lon.toFixed(2)}`;
    return cached(deps, key, VESSELS_CACHE_S, () => handleVessels(url.searchParams, env, deps));
  }
  if (url.pathname.startsWith('/api/om/')) return handleOpenMeteo(url, deps);
  return json({ error: 'Not found' }, 404);
}
