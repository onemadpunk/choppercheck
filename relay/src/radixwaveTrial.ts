import { calculateDistanceNm, decodeAircraftType } from '../../src/data/aircraftDecoder';
import { REGIONS, type Env, type Snapshot } from './relay';

const INTERVAL_MS = 30_000;
const MAX_TRIAL_MS = 24 * 3600_000;
const MAX_ATTEMPTS = 3_000;
const STATE_KEY = 'radixwave-trial-v1';
const SOURCE = 'radixwave';
const ATTRIBUTION = 'Aircraft data: Radixwave (https://radixwave.com/) / adsb.win (https://adsb.win/)';
// The area used in the successful free API comparison. One collection serves every intersecting region.
export const RADIXWAVE_TRIAL_BBOX = '57,62,-5,8';
interface Store { get<T>(key: string): Promise<T | undefined>; put<T>(key: string, value: T): Promise<void> }
interface State {
  month: string; attempts: number; limit: number; nextAt: number; policyCheckedAt: number;
  policyOk: boolean; result: string; snapshot?: Snapshot; truncated?: boolean;
}
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const monthOf = (now: number) => new Date(now).toISOString().slice(0, 7);
const empty = (now: number): State => ({ month: monthOf(now), attempts: 0, limit: MAX_ATTEMPTS,
  nextAt: 0, policyCheckedAt: 0, policyOk: false, result: 'not collected' });

function aircraftRow(a: any): any | null {
  if (!a || typeof a.hex !== 'string' || !/^[0-9a-f]{6}$/i.test(a.hex) ||
    !finite(a.lat) || a.lat < 57 || a.lat > 62 || !finite(a.lon) || a.lon < -5 || a.lon > 8 ||
    !finite(a.seen_pos) || a.seen_pos < 0 || a.seen_pos > 120 ||
    String(a.category ?? '').startsWith('C') || a.t === 'TWR') return null;
  const clean: any = { hex: a.hex.toLowerCase(), lat: a.lat, lon: a.lon, seen_pos: a.seen_pos };
  for (const field of ['flight', 'r', 't', 'category', 'type', 'squawk', 'emergency', 'ownOp']) {
    if (typeof a[field] === 'string' && a[field].length <= (field === 'ownOp' ? 100 : 24) && !/[\x00-\x1f]/.test(a[field])) clean[field] = a[field];
  }
  for (const field of ['alt_baro', 'alt_geom', 'gs', 'track', 'baro_rate', 'geom_rate', 'seen', 'messages', 'rssi',
    'ias', 'tas', 'mach', 'wd', 'ws', 'oat', 'tat', 'roll', 'mag_heading', 'true_heading', 'nav_qnh', 'nav_altitude_mcp', 'dbFlags']) {
    if (finite(a[field])) clean[field] = a[field];
  }
  if (a.alt_baro === 'ground') clean.alt_baro = 'ground';
  if (Array.isArray(a.nav_modes)) clean.nav_modes = a.nav_modes.filter((v: unknown) => typeof v === 'string').slice(0, 20);
  return clean;
}

/** On-demand, globally shared trial. Budget reservations are durable before an aircraft request starts. */
export class RadixwaveTrial {
  private state: State;
  private ready: Promise<void>;
  private pending?: Promise<Snapshot | null>;
  constructor(private store: Store, private env: Env, private fetcher: typeof fetch, private now: () => number) {
    this.state = empty(now());
    this.ready = (async () => {
      const stored = await store.get<State>(STATE_KEY);
      if (stored?.month === monthOf(now())) this.state = stored;
    })();
  }

  private configuration(now: number) {
    if (!this.env.RADIXWAVE_API_KEY) return 'disabled';
    const start = Date.parse(this.env.RADIXWAVE_TRIAL_START ?? '');
    const until = Date.parse(this.env.RADIXWAVE_TRIAL_UNTIL ?? '');
    if (!Number.isFinite(start) || !Number.isFinite(until) || until <= start || until - start > MAX_TRIAL_MS)
      return 'invalid trial window';
    return now < start ? 'scheduled' : now >= until ? 'expired' : 'active';
  }

  async health() {
    await this.ready;
    return { status: this.configuration(this.now()), lastResult: this.state.result,
      startsAt: this.env.RADIXWAVE_TRIAL_START ?? null, endsAt: this.env.RADIXWAVE_TRIAL_UNTIL ?? null,
      bbox: RADIXWAVE_TRIAL_BBOX, minimumIntervalSeconds: INTERVAL_MS / 1000,
      month: this.state.month, reservedUnits: this.state.attempts, unitCeiling: this.state.limit,
      freePlanVerifiedAt: this.state.policyOk ? this.state.policyCheckedAt : null,
      snapshotAt: this.state.snapshot?.now ?? null, truncated: this.state.truncated ?? false };
  }

  async getSnapshot(regionId: string): Promise<Snapshot | null> {
    await this.ready;
    const now = this.now();
    const region = REGIONS[regionId];
    if (this.configuration(now) !== 'active' || !region) return null;
    // Don't collect for a view whose circle cannot reach the test rectangle.
    const nearestLat = Math.max(57, Math.min(62, region.lat));
    const nearestLon = Math.max(-5, Math.min(8, region.lon));
    if (calculateDistanceNm(region.lat, region.lon, nearestLat, nearestLon) > region.radiusNm) return null;
    if (this.pending) return this.pending;
    if (now < this.state.nextAt) return this.currentSnapshot();
    const pending = this.collect();
    this.pending = pending;
    try { return await pending; }
    finally { if (this.pending === pending) this.pending = undefined; }
  }

  private currentSnapshot(): Snapshot | null {
    const snapshot = this.state.snapshot;
    return this.configuration(this.now()) === 'active' && snapshot && this.now() - snapshot.now <= 45_000 ? snapshot : null;
  }

  private async request(path: string) {
    return this.fetcher('https://api.radixwave.com' + path, { headers: {
      Accept: 'application/json', Authorization: 'Bearer ' + this.env.RADIXWAVE_API_KEY,
    }, signal: AbortSignal.timeout(8_000) });
  }

  private async collect(): Promise<Snapshot | null> {
    const now = this.now();
    if (this.state.month !== monthOf(now)) this.state = empty(now);
    try {
      if (!this.state.policyOk || now - this.state.policyCheckedAt >= 15 * 60_000) {
        const response = await this.request('/v1/usage');
        const body: any = response.ok ? await response.json() : null;
        const usage = body?.usage;
        this.state.policyCheckedAt = now;
        this.state.policyOk = response.ok && usage?.plan === 'free' && usage.overage_billed === false &&
          finite(usage.units) && usage.units >= 0 && finite(usage.unit_quota) && usage.unit_quota >= 0 &&
          !body.suspended && body?.limits?.maximum_rest_aircraft >= 250;
        if (!this.state.policyOk) {
          this.state.result = 'free allowance not verified';
          this.state.nextAt = now + 60_000;
          await this.store.put(STATE_KEY, this.state);
          return null;
        }
        // Leave 100 units for diagnostics/other use; never raise an earlier reservation ceiling.
        this.state.limit = Math.max(0, Math.min(this.state.limit, MAX_ATTEMPTS,
          this.state.attempts + Math.floor(usage.unit_quota - usage.units) - 100));
      }
      if (this.configuration(this.now()) !== 'active' || this.state.attempts >= this.state.limit) {
        this.state.result = 'trial budget exhausted';
        this.state.nextAt = Date.parse(this.env.RADIXWAVE_TRIAL_UNTIL!);
        await this.store.put(STATE_KEY, this.state);
        return null;
      }
      this.state.attempts++;
      this.state.nextAt = this.now() + INTERVAL_MS;
      this.state.result = 'collection reserved';
      // If this fails, no aircraft request is made. Reservations also survive a process crash.
      await this.store.put(STATE_KEY, this.state);
      const response = await this.request('/v1/aircraft?bbox=' + RADIXWAVE_TRIAL_BBOX + '&limit=250');
      if (!response.ok) {
        const retry = Number(response.headers.get('Retry-After'));
        this.state.nextAt = this.now() + Math.max(60_000, Math.min(3600_000, finite(retry) && retry > 0 ? retry * 1000 : 60_000));
        this.state.result = 'HTTP ' + response.status;
        if (response.status === 401 || response.status === 403) this.state.policyOk = false;
      } else {
        const data: any = await response.json();
        const stamp = finite(data?.now) ? (data.now < 1e12 ? data.now * 1000 : data.now) : NaN;
        if (!Array.isArray(data?.aircraft) || data.aircraft.length > 250 || !finite(stamp) ||
          this.now() - stamp > 45_000 || stamp > this.now() + 5_000) {
          this.state.result = 'stale or invalid snapshot';
        } else {
          const unique = new Map<string, any>();
          for (const raw of data.aircraft) {
            const a = aircraftRow(raw); if (!a) continue;
            const prior = unique.get(a.hex);
            if (!prior || a.seen_pos < prior.seen_pos) unique.set(a.hex, a);
          }
          const ac = [...unique.values()];
          this.state.snapshot = { ac, now: stamp, source: SOURCE, attribution: ATTRIBUTION, total: ac.length };
          this.state.truncated = data.truncated === true;
          this.state.result = 'ok, ' + ac.length + ' aircraft';
        }
      }
      await this.store.put(STATE_KEY, this.state);
      return this.currentSnapshot();
    } catch {
      // Don't log provider errors/credentials or let this optional feed break existing collection.
      this.state.result = 'trial collection unavailable';
      this.state.nextAt = this.now() + 60_000;
      return null;
    }
  }
}

const epoch = (value: number) => value < 1e12 ? value * 1000 : value;
const fresh = (a: any, stamp: number, now: number) => finite(a?.seen_pos) && a.seen_pos >= 0 &&
  now - epoch(stamp) + a.seen_pos * 1000 <= 45_000 && epoch(stamp) - a.seen_pos * 1000 <= now + 5_000;

/** Preserve original timestamps and sources; the browser's normal pooling chooses the newest position. */
export function addRadixwaveTrial(base: any, snapshot: Snapshot | null, regionId: string, now: number) {
  if (!snapshot) return base;
  const region = REGIONS[regionId];
  if (!region) return base;
  const ac = snapshot.ac.filter(a => calculateDistanceNm(region.lat, region.lon, a.lat, a.lon) <= region.radiusNm);
  const feed = { ...snapshot, ac, total: ac.length };
  const feeds = [...(base?.feeds ?? []), feed];
  const existing = new Set((base?.feeds ?? []).flatMap((f: any) => (f.ac ?? [])
    .filter((a: any) => fresh(a, f.now, now)).map((a: any) => String(a.hex).toLowerCase())));
  const additional = ac.filter(a => fresh(a, snapshot.now, now) && !existing.has(a.hex.toLowerCase()) &&
    (a.category === 'A7' || decodeAircraftType(a.t).isRotary));
  return { ...base, ac: [], now: Math.max(...feeds.map(f => epoch(f.now))), total: feeds.reduce((n, f) => n + f.ac.length, 0),
    source: feeds.map(f => f.source).join(' + '), attribution: feeds.map(f => f.attribution).join(' · '), feeds,
    region: regionId, feedAvailable: base?.feedAvailable === true || ac.some(a => fresh(a, snapshot.now, now)),
    partial: base?.partial ?? true, unavailableSources: base?.unavailableSources ?? [],
    coverageTrial: { source: SOURCE, freshAdditionalHelicoptersInRelay: additional.length,
      comparison: 'Current relay inputs only; direct browser feeds may also contain these aircraft.' } };
}
