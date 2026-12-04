import {
  createFlightSourceState, fetchRegion, REGIONS, restoreFlightSourceState, serializeFlightSourceState,
  type Env,
} from './relay';
import { collectSchedule, scheduleSupported, validScheduleDate } from './schedules';
import { SCHEDULE_BOARDS, supportsScheduleDate, ukScheduleDate, type ScheduleSource } from '../../src/types/schedules';
import { activeSupplementalState, IngestError, readSupplemental, supplementalHealth, supplementRegion, type SupplementalState } from './supplemental';
import { addRadixwaveTrial, RadixwaveTrial } from './radixwaveTrial';
import { AirplanesShared } from './airplanesShared';

interface PoolContext {
  storage: { get<T>(key: string): Promise<T | undefined>; put<T>(key: string, value: T): Promise<void> };
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}
interface Answer { body: string; status: number; expires: number }
interface StoredPool {
  version: 1;
  answers: Array<[string, Answer]>;
  sources: ReturnType<typeof serializeFlightSourceState>;
  nextStarts: Array<[string, number]>;
}
interface PoolOptions { fetch?: typeof fetch; now?: () => number; sleep?: (ms: number) => Promise<void> }
const HEADERS = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' };
const CACHE_MS = 5_000;
const STORAGE_KEY = 'pool-v1';

/** One named object for all visitors/regions. The edge Worker never collects aircraft itself. */
export class FlightPool {
  private sourceState = createFlightSourceState();
  private supplemental?: SupplementalState;
  private ingestQueue: Promise<void> = Promise.resolve();
  private answers = new Map<string, Answer>();
  private pending = new Map<string, Promise<Answer>>();
  private nextStarts = new Map<string, number>();
  private ready: Promise<void>;
  private persistQueue: Promise<void> = Promise.resolve();
  private persistenceFailed = false;
  private persistenceRetryAt = 0;
  private fetcher: typeof fetch;
  private now: () => number;
  private sleep: (ms: number) => Promise<void>;
  private radixwave: RadixwaveTrial;
  private airplanes: AirplanesShared;

  constructor(private ctx: PoolContext, private env: Env, options: PoolOptions = {}) {
    this.fetcher = options.fetch ?? ((input, init) => fetch(input, init));
    this.now = options.now ?? Date.now;
    this.sleep = options.sleep ?? (ms => new Promise(resolve => setTimeout(resolve, ms)));
    this.radixwave = new RadixwaveTrial(ctx.storage, env, this.fetcher, this.now);
    this.airplanes = new AirplanesShared(ctx.storage, env, this.now);
    this.ready = ctx.blockConcurrencyWhile(async () => {
      const stored = await ctx.storage.get<StoredPool>(STORAGE_KEY);
      const supplemental = await ctx.storage.get<SupplementalState>('supplemental-v1');
      this.supplemental = activeSupplementalState(supplemental);
      if (supplemental?.feeds.some(feed => feed.source === 'opensky')) {
        await ctx.storage.put('supplemental-v1', this.supplemental);
      }
      if (stored?.version === 1) {
        this.answers = new Map(stored.answers);
        this.sourceState = restoreFlightSourceState(stored.sources);
        this.nextStarts = new Map(stored.nextStarts);
      }
    });
  }

  private persist(): Promise<void> {
    // Capture immutable state now; serialise writes when different regions finish together.
    const value: StoredPool = structuredClone({ version: 1, answers: [...this.answers],
      sources: serializeFlightSourceState(this.sourceState), nextStarts: [...this.nextStarts] });
    const operation = this.persistQueue.then(() => this.ctx.storage.put(STORAGE_KEY, value));
    this.persistQueue = operation.catch(() => {});
    return operation.then(() => { this.persistenceFailed = false; }, error => {
      this.persistenceFailed = true;
      this.persistenceRetryAt = this.now() + 60_000;
      throw error;
    });
  }

  private async beforeSourceRequest(source: string) {
    // Public adsb.fi requests must be at least one second apart, including different regions.
    if (source !== 'adsb.fi' && source !== 'airplanes.live' && source !== 'flyitalyadsb') return;
    const reportedLimit = Number(this.sourceState.outcomes.get(source)?.quota?.['X-FIA-Limit-Per-Min']);
    const spacing = source === 'flyitalyadsb'
      ? Number.isFinite(reportedLimit) && reportedLimit > 0 ? Math.ceil(60_000 / Math.min(reportedLimit, 300)) + 50 : 2_100
      : 1_100;
    const now = this.now();
    const start = Math.max(now, this.nextStarts.get(source) ?? 0);
    this.nextStarts.set(source, start + spacing);
    if (start > now) await this.sleep(start - now);
  }

  private async response(answer: Answer, region?: string): Promise<Response> {
    const ttl = Math.max(0, Math.ceil((answer.expires - this.now()) / 1000));
    let body = region ? supplementRegion(answer.status === 200 ? JSON.parse(answer.body) : null, this.supplemental, region, this.now()) : null;
    if (region) body = await this.airplanes.supplement(body, region);
    if (region) body = addRadixwaveTrial(body, await this.radixwave.getSnapshot(region), region, this.now());
    const status = body ? 200 : answer.status;
    return new Response(body ? JSON.stringify(body) : answer.body, { status, headers: {
      ...HEADERS, 'Cache-Control': `public, max-age=${ttl}`, ...(status === 503 ? { 'Retry-After': '10' } : {}),
    } });
  }

  async fetch(request: Request): Promise<Response> {
    await this.ready;
    const url = new URL(request.url);
    if (url.pathname === '/api/ingest/supplemental') {
      if (request.method !== 'POST') return new Response('POST only', { status: 405 });
      try {
        const { radixwaveResult, airplanesResult, ...next } = await readSupplemental(request, this.env.SUPPLEMENTAL_FEED_PUBLIC_KEY, this.now());
        let radixwaveExchange: Awaited<ReturnType<RadixwaveTrial['exchangePi']>> | undefined;
        let airplanesExchange: Awaited<ReturnType<AirplanesShared['exchangePi']>> | undefined;
        const write = this.ingestQueue.then(async () => {
          if (this.supplemental && next.sentAt <= this.supplemental.sentAt) throw new IngestError('Upload already processed', 409);
          if (this.supplemental && this.now() - this.supplemental.receivedAt < 8_000) throw new IngestError('Upload too soon', 429);
          for (const prior of this.supplemental?.feeds ?? []) {
            if (!next.feeds.some(f => f.source === prior.source) && this.now() - prior.collectedAt <= 600_000) next.feeds.push(prior);
          }
          await this.ctx.storage.put('supplemental-v1', next);
          this.supplemental = next;
          radixwaveExchange = await this.radixwave.exchangePi(radixwaveResult);
          airplanesExchange = await this.airplanes.exchangePi(airplanesResult);
        });
        this.ingestQueue = write.catch(() => {}); await write;
        return Response.json({ ok: true, radixwaveJob: radixwaveExchange?.job ?? null,
          radixwaveAcknowledgedJobId: radixwaveExchange?.acknowledgedJobId ?? null,
          airplanesJob: airplanesExchange?.job ?? null,
          airplanesAcknowledgedJobId: airplanesExchange?.acknowledgedJobId ?? null }, { headers: { 'Cache-Control': 'no-store' } });
      } catch (e) {
        return Response.json({ error: e instanceof IngestError ? e.message : 'Supplemental storage unavailable' },
          { status: e instanceof IngestError ? e.status : 503, headers: { 'Cache-Control': 'no-store' } });
      }
    }
    if (request.method !== 'GET') return new Response('GET only', { status: 405, headers: HEADERS });
    if (url.pathname === '/health') return Response.json({ coordinator: 'global',
      scheduleCalendar: { day: ukScheduleDate(this.now()), sources: SCHEDULE_BOARDS.filter(board => board.bases.length).map(board => board.operator) },
      supplemental: supplementalHealth(this.supplemental, this.now()),
      radixwaveTrial: await this.radixwave.health(),
      airplanesShared: await this.airplanes.health(),
      storageAvailable: !this.persistenceFailed,
      lastResult: Object.fromEntries(this.sourceState.outcomes),
      regions: Object.fromEntries([...this.answers].filter(([id]) => Object.hasOwn(REGIONS, id)).map(([id, answer]) => [id, { status: answer.status, expiresAt: answer.expires }])),
    }, { headers: HEADERS });
    if (this.persistenceFailed) {
      if (this.now() >= this.persistenceRetryAt) {
        // Retry saving existing state before permitting any new upstream work (e.g. after a quota reset).
        try { await this.persist(); } catch { /* remain unavailable */ }
      }
      if (this.persistenceFailed) return Response.json({ feedAvailable: false, error: 'Flight storage unavailable' },
        { status: 503, headers: { ...HEADERS, 'Retry-After': '60' } });
    }
    if (url.pathname === '/api/schedules') {
      const operator = url.searchParams.get('operator') as ScheduleSource;
      const base = url.searchParams.get('base') ?? '', date = url.searchParams.get('date') ?? '';
      if (!scheduleSupported(operator, base)) return Response.json({ error: 'Unsupported schedule source or base' }, { status: 400, headers: HEADERS });
      if (!validScheduleDate(date, this.now()) || !supportsScheduleDate(operator, date, this.now()))
        return Response.json({ error: 'Unsupported schedule date', currentDay: ukScheduleDate(this.now()) }, { status: 400, headers: HEADERS });
      const key = `schedule:${operator}:${base}:${date}`;
      const hit = this.answers.get(key);
      if (hit && hit.expires > this.now()) return this.response(hit);
      let pending = this.pending.get(key);
      if (!pending) {
        pending = (async () => {
          let answer: Answer;
          try {
            const schedule = await collectSchedule(operator, base, date, this.fetcher, this.now());
            answer = { status: 200, body: JSON.stringify(schedule), expires: this.now() + 120_000 };
          } catch {
            answer = { status: 503, body: JSON.stringify({ error: 'Operator board unavailable' }), expires: this.now() + 30_000 };
          }
          for (const [oldKey, value] of this.answers) if (value.expires <= this.now()) this.answers.delete(oldKey);
          this.answers.set(key, answer);
          await this.persist();
          return answer;
        })();
        this.pending.set(key, pending);
      }
      try { return this.response(await pending); }
      finally { if (this.pending.get(key) === pending) this.pending.delete(key); }
    }
    const region = url.searchParams.get('regions') ?? '';
    if (url.pathname !== '/api/flights' || !Object.hasOwn(REGIONS, region))
      return new Response('Unknown region', { status: 400, headers: HEADERS });
    const cached = this.answers.get(region);
    if (cached && cached.expires > this.now()) return this.response(cached, region);

    let pending = this.pending.get(region);
    if (!pending) {
      pending = (async () => {
        const snapshot = await fetchRegion(region, this.env, { fetch: this.fetcher, now: this.now,
          flightState: this.sourceState, beforeSourceRequest: source => this.beforeSourceRequest(source) });
        const answer: Answer = { body: JSON.stringify(snapshot ?? { feedAvailable: false, retryAfterMs: 10_000 }),
          status: snapshot ? 200 : 503, expires: this.now() + CACHE_MS };
        this.answers.set(region, answer);
        // Persist before responding, including cooldowns and source collection budgets.
        // A persistence error fails closed; another edge must not bypass the coordinator and recollect.
        await this.persist();
        return answer;
      })();
      this.pending.set(region, pending);
    }
    try { return this.response(await pending, region); }
    finally { if (this.pending.get(region) === pending) this.pending.delete(region); }
  }
}
