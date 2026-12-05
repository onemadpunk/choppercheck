import { calculateDistanceNm, decodeAircraftType } from '../../src/data/aircraftDecoder';
import { REGIONS, type Env, type Snapshot } from './relay';
import { OFFSHORE_AREAS, areaForRegion, monthlyQueryDelay, radixwaveQueryPlan, monthEnd, RADIXWAVE_MONTHLY_CEILING, RADIXWAVE_RESERVE, type OffshoreArea } from './offshoreBudget';
import { freshScoutReport, flyingScoutHelicopter, isScoutNight } from '../../src/services/coverageScout';
import type { OffshoreCheck } from '../../src/types/coverage';

const MAX_TRIAL_MS = 32 * 86400_000;
const MAX_ATTEMPTS = RADIXWAVE_MONTHLY_CEILING;
const STATE_KEY = 'radixwave-offshore-v2';
const SOURCE = 'radixwave';
const PUBLIC_ERROR_CODES = new Set(['invalid_request', 'unauthorized', 'invalid_api_key', 'api_key_required',
  'account_suspended', 'request_shape_not_allowed', 'rate_limited', 'monthly_quota_exceeded',
  'policy_store_unavailable', 'usage_unavailable']);
const ATTRIBUTION = 'Aircraft data: Radixwave (https://radixwave.com/) / adsb.win (https://adsb.win/)';
interface Store { get<T>(key: string): Promise<T | undefined>; put<T>(key: string, value: T): Promise<void> }
export interface RadixwavePiJob { id: string; path: string; expiresAt: number; area?: OffshoreArea }
interface State {
  month: string; attempts: number; limit: number; nextAt: number; policyCheckedAt: number;
  policyOk: boolean; result: string; snapshots: Partial<Record<OffshoreArea, Snapshot>>; truncated?: boolean;
  piJob?: RadixwavePiJob;
  burst?: boolean;
  demand?: Partial<Record<OffshoreArea, number>>;
  gaps?: Partial<Record<OffshoreArea, { at: number; hexes: string[] }>>;
  // Only normal cadence deadlines can be shortened. Provider backoffs/lease failures never can.
  cadenceAt?: number;
  reservedAt?: number;
}
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const monthOf = (now: number) => new Date(now).toISOString().slice(0, 7);
const empty = (now: number): State => ({ month: monthOf(now), attempts: 0, limit: MAX_ATTEMPTS,
  nextAt: 0, policyCheckedAt: 0, policyOk: false, result: 'not collected', snapshots: {} });

function aircraftRow(a: any, area: OffshoreArea): any | null {
  const box = OFFSHORE_AREAS[area];
  if (!a || typeof a.hex !== 'string' || !/^[0-9a-f]{6}$/i.test(a.hex) ||
    !finite(a.lat) || a.lat < box.south || a.lat > box.north || !finite(a.lon) || a.lon < box.west || a.lon > box.east ||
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
  private pending?: Promise<void>;
  private demand = new Map<OffshoreArea, number>();
  private storageAvailable = true;
  private lastRequestAt = -Infinity;
  private piQueue: Promise<void> = Promise.resolve();
  constructor(private store: Store, private env: Env, private fetcher: typeof fetch, private now: () => number,
    private pause: (milliseconds: number) => Promise<void> = ms => new Promise(resolve => setTimeout(resolve, ms))) {
    this.state = empty(now());
    this.ready = (async () => {
      const stored = await store.get<State>(STATE_KEY);
      if (stored?.month === monthOf(now())) this.state = stored;
    })().catch(() => { this.storageAvailable = false; this.state.result = 'trial storage unavailable'; });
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
    const burst = this.env.RADIXWAVE_UNUSED_QUOTA_BURST === 'true';
    const plan = this.queryPlan();
    return { status: this.configuration(this.now()), lastResult: this.state.result,
      transport: this.env.RADIXWAVE_TRANSPORT === 'pi' ? 'pi' : 'cloud',
      collectorJob: this.state.piJob ? { kind: this.state.piJob.area ? 'aircraft' : 'usage', expiresAt: this.state.piJob.expiresAt } : null,
      activeAreas: this.activeDemands(this.now()).map(([area]) => area),
      startsAt: this.env.RADIXWAVE_TRIAL_START ?? null, endsAt: this.env.RADIXWAVE_TRIAL_UNTIL ?? null,
      areas: OFFSHORE_AREAS, minimumDayIntervalSeconds: burst ? 10 : 75,
      minimumNightIntervalSeconds: this.env.RADIXWAVE_NIGHT_SCOUT === 'true' ? (burst ? 10 : 60) : 600,
      unusedQuotaBurst: { enabled: burst, active: burst && plan.burst, unusedReleasedUnits: plan.unusedReleasedUnits,
        normalDayIntervalSeconds: 75, burstIntervalSeconds: 10 },
      nightScout: { enabled: this.env.RADIXWAVE_NIGHT_SCOUT === 'true',
        mode: plan.burst ? 'follow-up/burst' : plan.scout ? 'scout' : 'budget-paced',
        targetGlobalIntervalSeconds: ((burst && plan.burst) || plan.scout ? plan.delayMs : monthlyQueryDelay(this.now(), this.state.limit - this.state.attempts)) / 1000,
        scoutIntervalSeconds: 60, normalNightIntervalSeconds: 600,
        additionalReports: this.gapCount(this.now()), comparison: 'Fresh Radixwave airborne helicopters absent from loaded browser inputs; unavailable feeds cannot be compared.' },
      priorityHoursUtc: '05:00–19:00', nextRequestAt: this.state.nextAt,
      month: this.state.month, reservedUnits: this.state.attempts, unitCeiling: this.state.limit,
      freePlanVerifiedAt: this.state.policyOk ? this.state.policyCheckedAt : null,
      snapshots: Object.fromEntries(Object.entries(this.state.snapshots).map(([area, snap]) => [area, { collectedAt: snap!.now, aircraft: snap!.total }])),
      truncated: this.state.truncated ?? false };
  }

  private gapCount(now: number): number {
    return this.activeDemands(now).reduce((count, [area]) => {
      const gap = this.state.gaps?.[area], snap = this.state.snapshots[area];
      if (!gap || now - gap.at > 45_000 || gap.at > now || !snap) return count;
      return count + gap.hexes.filter(hex => snap.ac.some(a => a.hex === hex &&
        freshScoutReport(a, snap.now, now) && flyingScoutHelicopter(a))).length;
    }, 0);
  }

  async publicCadence(region: string): Promise<OffshoreCheck | null> {
    await this.ready;
    const now = this.now();
    if (!areaForRegion(region) || this.configuration(now) !== 'active') return null;
    const plan = this.queryPlan();
    const state = !this.storageAvailable ? 'unavailable' : this.state.piJob ? 'checking' :
      this.state.attempts >= this.state.limit ? 'paused' : !this.state.policyOk ? 'unavailable' : 'scheduled';
    return { region, state, mode: plan.burst ? 'follow-up' : plan.scout ? 'scout' : 'paced',
      nextSharedCheckAt: state === 'scheduled' ? Math.max(now, this.state.nextAt) : null,
      targetIntervalSeconds: plan.delayMs / 1000, sharedAreas: this.activeDemands(now).length, checkedAt: now };
  }

  private queryPlan() {
    const plan = radixwaveQueryPlan(this.now(), this.state.limit - this.state.attempts, this.state.limit, this.state.burst,
      { nightScout: this.env.RADIXWAVE_NIGHT_SCOUT === 'true', additionalHelicopter: this.gapCount(this.now()) > 0 });
    return plan.burst && this.env.RADIXWAVE_UNUSED_QUOTA_BURST !== 'true'
      ? { ...plan, burst: false, delayMs: plan.scout ? 60_000 : monthlyQueryDelay(this.now(), this.state.limit - this.state.attempts) }
      : plan;
  }

  /** Receives only identifiers already supplied by our own Radixwave snapshot, not another provider's data. */
  async reportCoverage(regionId: string, hexes: string[], otherFeeds: any[] = []): Promise<number> {
    await this.ready;
    return this.queuePi(async () => {
      const now = this.now(), area = areaForRegion(regionId);
      if (!isScoutNight(now) || !area || this.env.RADIXWAVE_NIGHT_SCOUT !== 'true' || this.configuration(now) !== 'active' ||
        !this.storageAvailable || !this.activeDemands(now).some(([id]) => id === area)) return 0;
      const snap = this.state.snapshots[area];
      const known = new Set(otherFeeds.flatMap(f => (f.ac ?? []).filter((a: any) => freshScoutReport(a, f.now, now))
        .map((a: any) => String(a.hex).toLowerCase())));
      const valid = [...new Set(hexes)].filter(hex => !known.has(hex) && snap?.ac.some(a => a.hex === hex &&
        freshScoutReport(a, snap.now, now) && flyingScoutHelicopter(a)));
      if (!valid.length) return 0;
      // A negative comparison from one viewer must not erase another viewer's recent positive comparison.
      const previous = this.state.gaps?.[area];
      if (previous && now - previous.at < 10_000) return previous.hexes.length;
      this.state.gaps = { ...this.state.gaps, [area]: { at: now, hexes: valid } };
      this.reconsiderCadence();
      try { await this.store.put(STATE_KEY, this.state); }
      catch { this.storageAvailable = false; this.state.result = 'Coverage hint storage unavailable'; return 0; }
      return valid.length;
    });
  }

  private reconsiderCadence() {
    if (this.state.piJob || !this.state.policyOk || this.state.nextAt !== this.state.cadenceAt ||
      !finite(this.state.reservedAt)) return;
    const plan = this.queryPlan();
    const delay = (this.env.RADIXWAVE_UNUSED_QUOTA_BURST === 'true' && plan.burst) || plan.scout
      ? plan.delayMs : monthlyQueryDelay(this.now(), this.state.limit - this.state.attempts);
    // Always use the last reservation as origin; repeated visitors cannot slide or multiply the deadline.
    this.state.nextAt = this.state.cadenceAt = this.state.reservedAt + delay;
  }

  async getSnapshot(regionId: string): Promise<Snapshot | null> {
    await this.ready;
    const now = this.now();
    const area = areaForRegion(regionId);
    if (this.configuration(now) !== 'active' || !area || !this.storageAvailable) return null;
    this.demand.set(area, now);
    if (this.env.RADIXWAVE_TRANSPORT === 'pi') {
      try {
        await this.queuePi(async () => {
          if (this.state.month !== monthOf(now)) this.state = empty(now);
          if (now - (this.state.demand?.[area] ?? 0) >= 30_000) {
            this.state.demand = { ...this.state.demand, [area]: now };
            await this.store.put(STATE_KEY, this.state);
          }
        });
      } catch {
        this.storageAvailable = false; this.state.result = 'Pi demand storage unavailable';
        return null;
      }
      return this.currentSnapshot(area);
    }
    if (this.pending) { await this.pending; return this.currentSnapshot(area); }
    this.reconsiderCadence();
    if (now < this.state.nextAt) return this.currentSnapshot(area);
    const pending = this.collect();
    this.pending = pending;
    try { await pending; return this.currentSnapshot(area); }
    finally { if (this.pending === pending) this.pending = undefined; }
  }

  private currentSnapshot(area: OffshoreArea): Snapshot | null {
    const snapshot = this.state.snapshots[area], now = this.now();
    if (this.configuration(now) !== 'active' || !snapshot || now - snapshot.now > 600_000) return null;
    if (now - snapshot.now <= 45_000) return snapshot;
    // A current envelope can carry old observations, but never renew their observation times.
    const ac = snapshot.ac.map(a => ({ ...a, seen_pos: a.seen_pos + (now - snapshot.now) / 1000 })).filter(a => a.seen_pos <= 600);
    return { ...snapshot, ac, now, total: ac.length, collectedAt: snapshot.now };
  }

  private async request(path: string) {
    // Usage checks also count against Free's one-request-per-second rate limit.
    const wait = 1100 - (this.now() - this.lastRequestAt);
    if (wait > 0) await this.pause(wait);
    if (this.configuration(this.now()) !== 'active') throw new Error('Inactive collection window');
    this.lastRequestAt = this.now();
    return this.fetcher('https://api.radixwave.com' + path, { headers: {
      Accept: 'application/json', Authorization: 'Bearer ' + this.env.RADIXWAVE_API_KEY,
      'User-Agent': 'ChopperCheck/1.0 (+https://choppercheck.com)',
    }, signal: AbortSignal.timeout(8_000) });
  }

  private verifyUsage(status: number, body: any, now: number): boolean {
    const usage = body?.usage;
    this.state.policyCheckedAt = now;
    const checks = {
      responseOk: status >= 200 && status < 300, freePlan: usage?.plan === 'free', noBilledOverage: usage?.overage_billed === false,
      validUnits: finite(usage?.units) && usage.units >= 0,
      validQuota: finite(usage?.unit_quota) && usage.unit_quota >= 0,
      notSuspended: !!body && !body.suspended, restCapacity: finite(body?.limits?.maximum_rest_aircraft) && body.limits.maximum_rest_aircraft >= 250,
    };
    const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
    this.state.policyOk = failed.length === 0;
    if (!this.state.policyOk) {
      delete this.state.cadenceAt;
      const code = PUBLIC_ERROR_CODES.has(body?.error) ? ` ${body.error}` : '';
      this.state.result = `free allowance not verified: HTTP ${status}${code}; ${failed.join(', ')}`;
      this.state.nextAt = now + 60_000;
      return false;
    }
    this.state.limit = Math.max(0, Math.min(this.state.limit, MAX_ATTEMPTS,
      this.state.attempts + Math.floor(usage.unit_quota - usage.units) - RADIXWAVE_RESERVE));
    this.state.result = 'Free allowance verified';
    return true;
  }

  private acceptAircraft(status: number, data: any, area: OffshoreArea, retry = 60) {
    if (status < 200 || status >= 300) {
      delete this.state.cadenceAt;
      this.state.nextAt = Math.max(this.state.nextAt, this.now() + Math.max(60_000, Math.min(3600_000, finite(retry) && retry > 0 ? retry * 1000 : 60_000)));
      this.state.result = 'HTTP ' + status;
      if (status === 401 || status === 403) this.state.policyOk = false;
      return;
    }
    const stamp = finite(data?.now) ? (data.now < 1e12 ? data.now * 1000 : data.now) : NaN;
    if (!Array.isArray(data?.aircraft) || data.aircraft.length > 250 || !finite(stamp) ||
      this.now() - stamp > 45_000 || stamp > this.now() + 5_000) {
      this.state.result = 'stale or invalid snapshot';
      return;
    }
    const unique = new Map<string, any>();
    for (const raw of data.aircraft) {
      const a = aircraftRow(raw, area); if (!a) continue;
      const prior = unique.get(a.hex);
      if (!prior || a.seen_pos < prior.seen_pos) unique.set(a.hex, a);
    }
    const ac = [...unique.values()];
    this.state.snapshots[area] = { ac, now: stamp, source: SOURCE, attribution: ATTRIBUTION, total: ac.length };
    this.state.truncated = data.truncated === true;
    this.state.result = 'ok, ' + ac.length + ' aircraft';
  }

  private activeDemands(now: number): Array<[OffshoreArea, number]> {
    const demand = this.env.RADIXWAVE_TRANSPORT === 'pi'
      ? Object.entries(this.state.demand ?? {}) as Array<[OffshoreArea, number]> : [...this.demand];
    return demand.filter(([, at]) => finite(at) && at <= now && now - at <= 120_000);
  }

  private activeArea(now: number) {
    return this.activeDemands(now)
      .sort(([a], [b]) => (this.state.snapshots[a]?.now ?? 0) - (this.state.snapshots[b]?.now ?? 0))[0]?.[0];
  }

  private exhausted(now: number) {
    if (this.state.attempts < this.state.limit) return false;
    this.state.result = 'trial budget exhausted';
    delete this.state.cadenceAt;
    this.state.nextAt = Math.min(monthEnd(now), Date.parse(this.env.RADIXWAVE_TRIAL_UNTIL!));
    return true;
  }

  private reserve(area: OffshoreArea) {
    const box = OFFSHORE_AREAS[area];
    this.state.attempts++;
    const plan = this.queryPlan();
    this.state.burst = this.env.RADIXWAVE_UNUSED_QUOTA_BURST === 'true' && plan.burst;
    this.state.reservedAt = this.now();
    this.state.nextAt = this.state.cadenceAt = this.now() + (this.state.burst || plan.scout
      ? plan.delayMs : monthlyQueryDelay(this.now(), this.state.limit - this.state.attempts));
    this.state.result = 'collection reserved';
    return `/v1/aircraft?bbox=${box.south},${box.north},${box.west},${box.east}&limit=250`;
  }

  /** Called only after authenticating the existing signed Pi upload. A job is delivered once. */
  exchangePi(result: unknown): Promise<{ job: RadixwavePiJob | null; acknowledgedJobId: string | null }> {
    return this.queuePi(() => this.exchangePiOnce(result));
  }

  private queuePi<T>(task: () => Promise<T>): Promise<T> {
    const operation = this.piQueue.then(task);
    this.piQueue = operation.then(() => {}, () => {});
    return operation;
  }

  private async exchangePiOnce(result: any) {
    await this.ready;
    const now = this.now();
    const ack = typeof result?.jobId === 'string' && /^[0-9a-f-]{36}$/.test(result.jobId) ? result.jobId : null;
    const reply = { job: null as RadixwavePiJob | null, acknowledgedJobId: ack };
    if (this.env.RADIXWAVE_TRANSPORT !== 'pi' || this.configuration(now) !== 'active' || !this.storageAvailable) return reply;
    if (this.state.month !== monthOf(now)) this.state = empty(now);
    try {
      const pending = this.state.piJob;
      if (pending && ack === pending.id && pending.expiresAt >= now) {
        const status = Number.isInteger(result.status) && result.status >= 100 && result.status <= 599 ? result.status : 503;
        if (pending.area) this.acceptAircraft(status, result.body, pending.area, result.retryAfter);
        else {
          delete this.state.cadenceAt;
          this.verifyUsage(status, result.body, now);
          if (this.state.policyOk) this.state.nextAt = now + 1100;
        }
        delete this.state.piJob;
        await this.store.put(STATE_KEY, this.state);
      } else if (pending && pending.expiresAt < now) {
        delete this.state.cadenceAt;
        delete this.state.piJob;
        this.state.result = 'Pi collection job expired';
        this.state.nextAt = Math.max(this.state.nextAt, now + 60_000);
        await this.store.put(STATE_KEY, this.state);
      }
      this.reconsiderCadence();
      if (this.state.piJob || now < this.state.nextAt) return reply;
      const area = this.activeArea(now);
      if (!area) return reply;
      const policyNeeded = !this.state.policyOk || now - this.state.policyCheckedAt >= 15 * 60_000;
      if (!policyNeeded && this.exhausted(now)) { await this.store.put(STATE_KEY, this.state); return reply; }
      const path = policyNeeded ? '/v1/usage' : this.reserve(area);
      if (policyNeeded) { this.state.result = 'Pi allowance check leased'; delete this.state.cadenceAt; }
      const job: RadixwavePiJob = { id: crypto.randomUUID(), path, expiresAt: now + 45_000, ...(policyNeeded ? {} : { area }) };
      this.state.piJob = job;
      // Persist the lease and data reservation before the Pi can spend a provider unit.
      await this.store.put(STATE_KEY, this.state);
      reply.job = job;
    } catch {
      this.storageAvailable = false;
      this.state.result = 'Pi trial storage unavailable';
    }
    return reply;
  }

  private async collect(): Promise<void> {
    const now = this.now();
    if (this.state.month !== monthOf(now)) this.state = empty(now);
    try {
      if (!this.state.policyOk || now - this.state.policyCheckedAt >= 15 * 60_000) {
        const response = await this.request('/v1/usage');
        const body: any = await response.json().catch(() => null);
        if (!this.verifyUsage(response.status, body, now)) { await this.store.put(STATE_KEY, this.state); return; }
      }
      if (this.configuration(this.now()) !== 'active' || this.exhausted(now)) {
        await this.store.put(STATE_KEY, this.state); return;
      }
      const area = this.activeArea(now);
      if (!area) return;
      const path = this.reserve(area);
      await this.store.put(STATE_KEY, this.state);
      const response = await this.request(path);
      const body = await response.json().catch(() => null);
      this.acceptAircraft(response.status, body, area, Number(response.headers.get('Retry-After')));
      await this.store.put(STATE_KEY, this.state);
    } catch {
      this.state.result = 'trial collection unavailable';
      delete this.state.cadenceAt;
      this.state.nextAt = Math.max(this.state.nextAt, this.now() + 60_000);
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
