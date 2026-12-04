import test from 'node:test';
import assert from 'node:assert/strict';
import { RadixwaveTrial, addRadixwaveTrial } from '../relay/src/radixwaveTrial';
import { FlightPool } from '../relay/src/flightPool';
import { normalizeTraffic, classifyLiveAircraft } from '../src/services/radarService';
import type { Env } from '../relay/src/relay';

const START = Date.parse('2026-12-03T18:00:00Z');
const END = Date.parse('2027-01-01T00:00:00Z');
const ENV: Env = { RADIXWAVE_API_KEY: 'private-test-key', RADIXWAVE_TRIAL_START: new Date(START).toISOString(),
  RADIXWAVE_TRIAL_UNTIL: new Date(END).toISOString() };
const report = (extra = {}) => ({ hex: '407f56', flight: 'TEST38N', r: 'TEST-ONLY', t: 'EC75',
  lat: 59.1, lon: -0.65, alt_baro: 3500, gs: 130, track: 202, seen_pos: 4, type: 'other', ...extra });
function storage() {
  const data = new Map<string, any>();
  return { data, async get<T>(key: string) { return structuredClone(data.get(key)) as T | undefined; },
    async put<T>(key: string, value: T) { data.set(key, structuredClone(value)); } };
}
function provider(now: () => number, opts: { used?: number; plan?: string; status?: number; data?: any } = {}) {
  const calls: string[] = [];
  const fetcher = (async (input: any, init?: RequestInit) => {
    const url = String(input); calls.push(url);
    assert.equal((init?.headers as any).Authorization, 'Bearer private-test-key');
    assert.equal((init?.headers as any)['User-Agent'], 'ChopperCheck/1.0 (+https://choppercheck.com)');
    if (url.endsWith('/usage')) return Response.json({ usage: { plan: opts.plan ?? 'free', overage_billed: false,
      units: opts.used ?? 0, unit_quota: 25000 }, limits: { maximum_rest_aircraft: 250 } });
    if (opts.status) return new Response('', { status: opts.status, headers: { 'Retry-After': '60' } });
    assert.match(url, /bbox=(56\.8,62\.5,-5\.5,6\.5|62,69,0\.5,13\.5)&limit=250$/);
    return Response.json(opts.data ?? { now: now() / 1000, aircraft: [url.includes('bbox=62,') ? report({ hex: '478610', lat: 65, lon: 7 }) : report()] });
  }) as typeof fetch;
  return { calls, fetcher, dataCalls: () => calls.filter(url => url.includes('/aircraft?')).length };
}

test('100 concurrent visitors and multiple regions share one trial collection; original ages survive restart', async () => {
  let now = START;
  const store = storage(), upstream = provider(() => now);
  const trial = new RadixwaveTrial(store, ENV, upstream.fetcher, () => now);
  const snapshots = await Promise.all(Array.from({ length: 100 }, () => trial.getSnapshot('north-sea')));
  assert.equal(upstream.dataCalls(), 1);
  assert.equal(upstream.calls.length, 2); // One free-plan check, one data request.
  assert.ok(snapshots.every(s => s?.now === START && s.ac[0].seen_pos === 4));
  now += 20_000;
  const restarted = new RadixwaveTrial(store, ENV, upstream.fetcher, () => now);
  const snapshot = await restarted.getSnapshot('north-sea');
  assert.equal(snapshot?.now, START);
  assert.equal(snapshot?.ac[0].seen_pos, 4);
  assert.equal(upstream.dataCalls(), 1);
  now = (await restarted.health()).nextRequestAt + 1;
  await restarted.getSnapshot('norway-central');
  assert.equal(upstream.dataCalls(), 2);
  assert.equal((await restarted.health()).reservedUnits, 2);
});

test('usage checks and aircraft calls share the Free plan per-second request limit', async () => {
  let now = START;
  const times: number[] = [], upstream = provider(() => now);
  const fetcher = (async (...args: Parameters<typeof fetch>) => { times.push(now); return upstream.fetcher(...args); }) as typeof fetch;
  const trial = new RadixwaveTrial(storage(), ENV, fetcher, () => now, async milliseconds => { now += milliseconds; });
  await trial.getSnapshot('north-sea');
  assert.equal(times.length, 2);
  assert.ok(times[1] - times[0] >= 1100);
  now = (await trial.health()).nextRequestAt + 1;
  await trial.getSnapshot('north-sea');
  assert.ok(times[2] - times[1] >= 1100);
});

test('durable unit ceiling survives restart and fails closed when allowance is nearly exhausted', async () => {
  let now = START;
  const store = storage(), upstream = provider(() => now, { used: 23998 });
  let trial = new RadixwaveTrial(store, ENV, upstream.fetcher, () => now);
  await trial.getSnapshot('north-sea');
  now = (await trial.health()).nextRequestAt + 1;
  trial = new RadixwaveTrial(store, ENV, upstream.fetcher, () => now);
  await trial.getSnapshot('north-sea');
  now += 1;
  trial = new RadixwaveTrial(store, ENV, upstream.fetcher, () => now);
  await trial.getSnapshot('north-sea');
  assert.equal(upstream.dataCalls(), 2);
  const health = await trial.health();
  assert.equal(health.unitCeiling, 2);
  assert.equal(health.reservedUnits, 2);
});

test('no key, scheduled/expired/overlong windows, and an outside region never call the trial API', async () => {
  for (const [env, now, region] of [
    [{ ...ENV, RADIXWAVE_API_KEY: undefined }, START, 'north-sea'],
    [ENV, START - 1, 'north-sea'],
    [ENV, END, 'north-sea'],
    [{ ...ENV, RADIXWAVE_TRIAL_UNTIL: new Date(START + 40 * 86400_000).toISOString() }, START, 'north-sea'],
    [ENV, START, 'south-uk'],
  ] as [Env, number, string][]) {
    const upstream = provider(() => now);
    assert.equal(await new RadixwaveTrial(storage(), env, upstream.fetcher, () => now).getSnapshot(region), null);
    assert.equal(upstream.calls.length, 0);
  }
});

test('paid plans and storage failure cannot trigger a billable aircraft request', async () => {
  const paid = provider(() => START, { plan: 'developer' });
  assert.equal(await new RadixwaveTrial(storage(), ENV, paid.fetcher, () => START).getSnapshot('north-sea'), null);
  assert.equal(paid.dataCalls(), 0);
  const store = storage(), upstream = provider(() => START);
  store.put = async () => { throw new Error('disk full'); };
  assert.equal(await new RadixwaveTrial(store, ENV, upstream.fetcher, () => START).getSnapshot('north-sea'), null);
  assert.equal(upstream.dataCalls(), 0);
});

test('a refused allowance check exposes only HTTP status and fixed check names without collecting aircraft', async () => {
  for (const body of ['private-test-key provider error body', JSON.stringify({error:'api_key_required',detail:'private-test-key'})]) {
  const calls: string[] = [];
  const fetcher = (async (input: any) => {
    calls.push(String(input));
    return new Response(body, { status: 403 });
  }) as typeof fetch;
  const trial = new RadixwaveTrial(storage(), ENV, fetcher, () => START);
  assert.equal(await trial.getSnapshot('north-sea'), null);
  assert.equal(calls.length, 1);
  assert.ok(calls[0].endsWith('/usage'));
  const health = await trial.health();
  assert.match(health.lastResult, /HTTP 403(?: api_key_required)?; responseOk/);
  if (body.startsWith('{')) assert.match(health.lastResult, /api_key_required/);
  assert.ok(!JSON.stringify(health).includes('private-test-key'));
  assert.equal(health.reservedUnits, 0);
  }
});

test('rate limits preserve original snapshot age, back off, and count even failed attempts conservatively', async () => {
  let now = START;
  const store = storage(), upstream = provider(() => now, { status: 429 });
  const trial = new RadixwaveTrial(store, ENV, upstream.fetcher, () => now);
  assert.equal(await trial.getSnapshot('north-sea'), null);
  now += 30_000;
  assert.equal(await trial.getSnapshot('north-sea'), null);
  assert.equal(upstream.dataCalls(), 1);
  assert.equal((await trial.health()).reservedUnits, 1);
  now = (await trial.health()).nextRequestAt + 1;
  await trial.getSnapshot('north-sea');
  assert.equal(upstream.dataCalls(), 2);
});

test('pooling retains source/time, reports relay-only additions, and does not replace the freshest existing observation', () => {
  const existing = report({ seen_pos: 1, lat: 59.2 });
  const base = { feeds: [{ source: 'existing', now: START, ac: [existing] }], feedAvailable: true, partial: false };
  const snap = { source: 'radixwave', attribution: 'Aircraft data: Radixwave', now: START, total: 3,
    ac: [report(), report({ hex: '406683' }), report({ hex: 'abcdef', lat: 20, lon: 10 })] };
  const body = addRadixwaveTrial(base, snap, 'north-sea', START);
  assert.equal(body.feeds.length, 2);
  assert.equal(body.feeds[1].ac.length, 2);
  assert.equal(body.coverageTrial.freshAdditionalHelicoptersInRelay, 1);
  const facility = { lat: 60, lon: -1, code: 'TEST' } as any;
  const normalized = body.feeds.flatMap((f: any) => normalizeTraffic(f, facility, START));
  const times = normalized.filter((a: any) => a.hex === '407F56').map((a: any) => a.observedAt);
  assert.deepEqual(times, [START - 1000, START - 4000]);
  assert.equal(addRadixwaveTrial(base, null, 'north-sea', START), base);
});

test('production FlightPool adds trial alongside existing feeds and hides credentials in health', async () => {
  const store = storage(), upstream = provider(() => START);
  const pool = new FlightPool({ storage: store, blockConcurrencyWhile: f => f() }, ENV, { now: () => START,
    fetch: (async (input: any, init?: RequestInit) => String(input).includes('radixwave.com') ? upstream.fetcher(input, init) :
      Response.json({ now: START, ac: [report({ hex: '406683' })] })) as typeof fetch });
  const request = () => new Request('https://pool/api/flights?regions=north-sea');
  const responses = await Promise.all(Array.from({ length: 100 }, () => pool.fetch(request())));
  const body: any = await responses[0].json();
  assert.ok(body.feeds.some((f: any) => f.source === 'radixwave'));
  assert.ok(body.feeds.some((f: any) => f.source === 'airplanes.live'));
  assert.equal(body.coverageTrial.freshAdditionalHelicoptersInRelay, 1);
  assert.equal(upstream.dataCalls(), 1);
  const health: any = await (await pool.fetch(new Request('https://pool/health'))).json();
  assert.equal(health.radixwaveTrial.reservedUnits, 1);
  assert.ok(!JSON.stringify(health).includes('private-test-key'));
});

test('malformed rows cannot break the existing pool, duplicates do not inflate gains, and expiry hides saved trial data', async () => {
  let now = START;
  const upstream = provider(() => now, { data: { now: START / 1000, aircraft: [report({ hex: 407156 }),
    report({ seen_pos: -1 }), report({ lat: 80 }), report({ category: 'C1' }),
    report({ seen_pos: 30, t: {}, ownOp: 123 }), report({ seen_pos: 2 }), report({ seen_pos: 8 })] } });
  const store = storage(), trial = new RadixwaveTrial(store, ENV, upstream.fetcher, () => now);
  const snap = await trial.getSnapshot('north-sea');
  assert.equal(snap?.ac.length, 1);
  assert.equal(snap?.ac[0].seen_pos, 2);
  assert.equal(addRadixwaveTrial(null, snap, 'north-sea', now).coverageTrial.freshAdditionalHelicoptersInRelay, 1);
  now = END;
  assert.equal(await trial.getSnapshot('north-sea'), null);
  assert.equal(upstream.dataCalls(), 1);
  const disabled = new RadixwaveTrial(store, { ...ENV, RADIXWAVE_API_KEY: undefined }, upstream.fetcher, () => START + 1000);
  assert.equal(await disabled.getSnapshot('north-sea'), null);
});

test('rationed cached reports keep their original position time and become last-seen rather than live', async () => {
  let now = START;
  const upstream = provider(() => now, { used: 23998 });
  const trial = new RadixwaveTrial(storage(), ENV, upstream.fetcher, () => now);
  await trial.getSnapshot('north-sea');
  now += 90_000;
  const cached = await trial.getSnapshot('north-sea');
  assert.equal(upstream.dataCalls(),1);
  assert.equal(cached?.collectedAt,START);
  assert.equal(cached?.ac[0].seen_pos,94);
  const facility = {lat:60,lon:-1,code:'TEST'} as any;
  assert.equal(normalizeTraffic(cached,facility,now).length,0);
  const retained = classifyLiveAircraft(cached!.ac[0],facility,cached!.now,'radixwave',now,{retainOlderReport:true});
  assert.equal(retained?.observedAt,START-4000);
});
