import { REGIONS, type Env } from './relay';
import { supplementRegion, type SupplementalFeed } from './supplemental';

const KEY = 'airplanes-shared-v1';
const DAY = 86_400_000;
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
interface Store { get<T>(key: string): Promise<T | undefined>; put<T>(key: string, value: T): Promise<void> }
export interface AirplanesJob { id: string; path: string; region: string; expiresAt: number }
interface State {
  day: number; attempts: number; nextAt: number; result: string;
  demand: Record<string, number>; lastAttempt: Record<string, number>;
  feeds: Record<string, SupplementalFeed>; job?: AirplanesJob;
}

/** Explicit opt-in only: HTTP 200 and feeder status do not establish a public-cache licence or quota. */
export function airplanesSharedEnabled(env: Env) {
  const allowance = Number(env.AIRPLANES_DAILY_REQUEST_LIMIT);
  const seconds = Number(env.AIRPLANES_MIN_INTERVAL_SECONDS);
  return env.AIRPLANES_SHARED_PERMISSION === 'confirmed' && Number.isSafeInteger(allowance) &&
    allowance >= 2 && allowance <= 86400 && Number.isFinite(seconds) && seconds >= 1 && seconds <= 86400;
}

/** One durable daily budget, all viewers and regions. No provider calls run in the Worker. */
export class AirplanesShared {
  private state: State;
  private ready: Promise<void>;
  private queue: Promise<void> = Promise.resolve();
  private available = true;
  constructor(private store: Store, private env: Env, private now: () => number) {
    this.state = { day: Math.floor(now() / DAY), attempts: 0, nextAt: 0, result: 'not collected',
      demand: {}, lastAttempt: {}, feeds: {} };
    this.ready = store.get<State>(KEY).then(stored => { if (stored) this.state = stored; })
      .catch(() => { this.available = false; });
  }

  private serial<T>(task: () => Promise<T>) {
    const result = this.queue.then(async () => { await this.ready; return task(); });
    this.queue = result.then(() => {}, () => {});
    return result;
  }
  private async persist() {
    try { await this.store.put(KEY, this.state); }
    catch (e) { this.available = false; throw e; }
  }
  private ceiling() { return Math.floor(Number(this.env.AIRPLANES_DAILY_REQUEST_LIMIT) * 0.9); }
  private rollover() {
    const day = Math.floor(this.now() / DAY);
    if (day > this.state.day) { this.state.day = day; this.state.attempts = 0; }
  }
  private active() {
    return Object.entries(this.state.demand).filter(([region, at]) => Object.hasOwn(REGIONS, region) &&
      finite(at) && at <= this.now() && this.now() - at <= 120_000);
  }

  async health() {
    await this.ready;
    return { enabled: airplanesSharedEnabled(this.env), storageAvailable: this.available, transport: 'pi',
      status: this.state.result, day: new Date(this.state.day * DAY).toISOString().slice(0, 10),
      reservedRequests: this.state.attempts, dailyCeiling: airplanesSharedEnabled(this.env) ? this.ceiling() : null,
      nextRequestAt: this.state.nextAt, activeRegions: this.active().map(([region]) => region),
      snapshots: Object.fromEntries(Object.entries(this.state.feeds).map(([region, f]) => [region,
        { collectedAt: f.collectedAt, aircraft: f.ac.length }])) };
  }

  async supplement(base: any, region: string) {
    if (!airplanesSharedEnabled(this.env) || !Object.hasOwn(REGIONS, region)) return base;
    return this.serial(async () => {
      if (!this.available) return base;
      this.rollover();
      try {
        if (this.now() - (this.state.demand[region] ?? 0) >= 30_000) {
          this.state.demand[region] = this.now();
          await this.persist();
        }
      } catch { return base; }
      const f = this.state.feeds[region];
      return f ? supplementRegion(base, { sentAt: this.now(), receivedAt: this.now(), feeds: [f] }, region, this.now()) : base;
    });
  }

  /** Invoked only after the existing Ed25519 upload has authenticated the Pi. */
  exchangePi(result: any): Promise<{ job: AirplanesJob | null; acknowledgedJobId: string | null }> {
    return this.serial(async () => {
      const ack = typeof result?.jobId === 'string' && /^[0-9a-f-]{36}$/.test(result.jobId) ? result.jobId : null;
      const reply = { job: null as AirplanesJob | null, acknowledgedJobId: ack };
      if (!airplanesSharedEnabled(this.env) || !this.available) return reply;
      this.rollover();
      const now = this.now(), pending = this.state.job;
      try {
        if (pending && ack === pending.id && pending.expiresAt >= now) {
          const status = Number.isInteger(result.status) ? result.status : 503;
          if (status === 200 && this.validFeed(result.body, now)) {
            const ac = result.body.ac.filter((a: any) => !String(a.category ?? '').startsWith('C') && a.t !== 'TWR')
              .map((a: any) => Object.fromEntries(Object.entries({ ...a, hex: a.hex.toLowerCase() }).filter(([key, value]) =>
              ['hex', 'lat', 'lon', 'observedAt', 'alt_geom', 'gs', 'track', 'baro_rate', 'geom_rate'].includes(key)
                ? (key === 'hex' ? typeof value === 'string' : finite(value))
                : key === 'alt_baro' ? value === 'ground' || finite(value)
                : ['flight', 'r', 't', 'ownOp', 'category', 'squawk'].includes(key) && typeof value === 'string' &&
                  value.length <= (key === 'ownOp' ? 100 : 16) && !/[\x00-\x1f]/.test(value))));
            this.state.feeds[pending.region] = { source: 'airplanes.live', collectedAt: result.body.collectedAt, ac };
            this.state.result = 'ok';
          } else {
            this.state.result = 'invalid response or HTTP ' + status;
            const retry = finite(result.retryAfter) && result.retryAfter > 0 ? result.retryAfter * 1000 : 0;
            this.state.nextAt = Math.max(this.state.nextAt, now + Math.max(retry, status === 401 || status === 403 ? 900_000 : 60_000));
          }
          delete this.state.job;
          await this.persist();
        } else if (pending && pending.expiresAt < now) {
          delete this.state.job;
          this.state.result = 'Pi job expired';
          this.state.nextAt = Math.max(this.state.nextAt, now + 60_000);
          await this.persist();
        }
        const regions = this.active().sort(([a], [b]) =>
          (this.state.lastAttempt[a] ?? 0) - (this.state.lastAttempt[b] ?? 0));
        const end = (this.state.day + 1) * DAY;
        if (this.state.job || !regions.length || now < this.state.nextAt ||
          this.state.attempts >= this.ceiling() || end - now < 60_000) return reply;
        const region = regions[0][0], circle = REGIONS[region];
        this.state.attempts++;
        this.state.lastAttempt[region] = now;
        // Pace the remaining allowance across the rest of the UTC day; retain 10% as reserve.
        this.state.nextAt = now + Math.max(Number(this.env.AIRPLANES_MIN_INTERVAL_SECONDS) * 1000,
          Math.ceil((end - now) / Math.max(1, this.ceiling() - this.state.attempts + 1)));
        const job: AirplanesJob = { id: crypto.randomUUID(), region, expiresAt: now + 45_000,
          path: `/v2/point/${circle.lat}/${circle.lon}/${circle.radiusNm}` };
        this.state.job = job;
        await this.persist(); // Failed/lost jobs stay charged; no replay or refund.
        reply.job = job;
      } catch { this.state.result = 'shared storage unavailable'; }
      return reply;
    });
  }

  private validFeed(body: any, now: number): body is { collectedAt: number; ac: any[] } {
    return body && finite(body.collectedAt) && body.collectedAt <= now + 5000 && now - body.collectedAt <= 45_000 &&
      Array.isArray(body.ac) && body.ac.length <= 2000 && body.ac.every((a: any) =>
        a && typeof a.hex === 'string' && /^[0-9a-f]{6}$/i.test(a.hex) && finite(a.lat) && Math.abs(a.lat) <= 90 &&
        finite(a.lon) && Math.abs(a.lon) <= 180 && finite(a.observedAt) && a.observedAt <= body.collectedAt + 5000 &&
        a.observedAt <= now + 5000 && now - a.observedAt <= 600_000);
  }
}
