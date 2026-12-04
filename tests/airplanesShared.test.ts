import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { AirplanesShared } from '../relay/src/airplanesShared';
import { FlightPool } from '../relay/src/flightPool';
import { fetchRegionSnapshot } from '../src/services/radarService';
import type { Env } from '../relay/src/relay';

const START = Date.parse('2026-12-04T10:00:00Z');
// Synthetic test entitlement only. These numbers are NOT a verified provider allowance.
const ENV: Env = { AIRPLANES_SHARED_PERMISSION: 'confirmed', AIRPLANES_DAILY_REQUEST_LIMIT: '100', AIRPLANES_MIN_INTERVAL_SECONDS: '1' };
function storage() {
  const values = new Map<string, any>();
  return { values, async get<T>(key: string) { return structuredClone(values.get(key)) as T | undefined; },
    async put(key: string, value: unknown) { values.set(key, structuredClone(value)); } };
}
const result = (job: any, now: number, more = {}) => ({ jobId: job.id, status: 200,
  body: { collectedAt: now - 5000, ac: [{ hex: '407abc', lat: 60, lon: -1, t: 'S92',
    observedAt: now - 9000, alt_baro: 'ground', ...more }] } });

test('unknown permission or allowance cannot issue Airplanes jobs', async () => {
  for (const env of [{}, { ...ENV, AIRPLANES_SHARED_PERMISSION: undefined },
    { ...ENV, AIRPLANES_DAILY_REQUEST_LIMIT: 'NaN' }, { ...ENV, AIRPLANES_MIN_INTERVAL_SECONDS: '0' }]) {
    const broker = new AirplanesShared(storage(), env, () => START);
    await broker.supplement(null, 'north-sea');
    assert.equal((await broker.exchangePi(undefined)).job, null);
  }
});

test('100 viewers share one durable reservation; jobs are not replayed after restart', async () => {
  const store = storage(); let now = START, broker = new AirplanesShared(store, ENV, () => now);
  await Promise.all(Array.from({ length: 100 }, () => broker.supplement(null, 'north-sea')));
  const replies = await Promise.all(Array.from({ length: 100 }, () => broker.exchangePi(undefined)));
  assert.equal(replies.filter(r => r.job).length, 1);
  const job = replies.find(r => r.job)!.job!;
  assert.equal(job.path, '/v2/point/58.7/-0.5/250');
  broker = new AirplanesShared(store, ENV, () => now);
  assert.equal((await broker.exchangePi(undefined)).job, null);
  now += 10_000;
  await broker.exchangePi(result(job, now, { unrelated: 'must be dropped' }));
  const body = await broker.supplement(null, 'north-sea');
  assert.equal(body.feeds[0].ac[0].alt_baro, 'ground');
  assert.equal(body.feeds[0].ac[0].seen_pos, 9);
  assert.equal(body.feeds[0].ac[0].unrelated, undefined);
  now += 41_000;
  await broker.exchangePi(result(job, now));
  const retained = await broker.supplement(null, 'north-sea');
  assert.equal(retained.feeds[0].ac[0].seen_pos, 50);
  assert.equal(retained.feedAvailable, false);
  assert.equal((await broker.health()).reservedRequests, 1);
});

test('idle views, unknown regions, late results and failed durable writes cannot spend', async () => {
  let now = START; const store = storage(), broker = new AirplanesShared(store, ENV, () => now);
  assert.equal((await broker.exchangePi(undefined)).job, null);
  await broker.supplement(null, '__proto__');
  assert.equal((await broker.exchangePi(undefined)).job, null);
  await broker.supplement(null, 'north-sea');
  const job = (await broker.exchangePi(undefined)).job!;
  now = job.expiresAt + 1;
  await broker.exchangePi(result(job, now));
  assert.equal(await broker.supplement(null, 'north-sea'), null);
  now += 180_000;
  assert.equal((await broker.exchangePi(undefined)).job, null);
  const broken = storage(); broken.put = async () => { throw new Error('disk full'); };
  const failed = new AirplanesShared(broken, ENV, () => now);
  await failed.supplement(null, 'north-sea');
  assert.equal((await failed.exchangePi(undefined)).job, null);
});

test('Retry-After and midnight reservation rules survive the UTC day change', async () => {
  let now = START; const store = storage(); let broker = new AirplanesShared(store,
    { ...ENV, AIRPLANES_DAILY_REQUEST_LIMIT: '3' }, () => now);
  await broker.supplement(null, 'north-sea'); await broker.supplement(null, 'norway-central');
  const job = (await broker.exchangePi(undefined)).job!;
  now += 10_000; await broker.exchangePi({ jobId: job.id, status: 429, retryAfter: 100000 });
  const next = (await broker.health()).nextRequestAt;
  assert.ok(next >= now + 100000000);
  now = Date.parse('2026-12-05T00:00:01Z');
  broker = new AirplanesShared(store, { ...ENV, AIRPLANES_DAILY_REQUEST_LIMIT: '3' }, () => now);
  await broker.supplement(null, 'north-sea');
  assert.equal((await broker.health()).reservedRequests, 0);
  assert.equal((await broker.exchangePi(undefined)).job, null); // Retry-After crosses midnight.

  now = Date.parse('2026-12-04T23:59:15Z');
  const late = new AirplanesShared(storage(), ENV, () => now);
  await late.supplement(null, 'north-sea');
  assert.equal((await late.exchangePi(undefined)).job, null);
});

test('all active regions share the ceiling and rotate fairly; the next day restores only the daily budget', async () => {
  let now = START; const store = storage();
  const broker = new AirplanesShared(store, { ...ENV, AIRPLANES_DAILY_REQUEST_LIMIT: '4' }, () => now);
  const regions: string[] = [];
  for (let i = 0; i < 3; i++) {
    await broker.supplement(null, 'north-sea'); await broker.supplement(null, 'norway-central');
    const job = (await broker.exchangePi(undefined)).job!;
    regions.push(job.region);
    now += 10_000;
    await broker.exchangePi(result(job, now));
    if (i < 2) now = (await broker.health()).nextRequestAt;
  }
  assert.deepEqual(regions, ['north-sea', 'norway-central', 'north-sea']);
  assert.equal((await broker.health()).reservedRequests, 3);
  now = Date.parse('2026-12-04T23:58:00Z');
  await broker.supplement(null, 'north-sea');
  assert.equal((await broker.exchangePi(undefined)).job, null);
  now = Date.parse('2026-12-05T00:00:01Z');
  await broker.supplement(null, 'north-sea');
  assert.ok((await broker.exchangePi(undefined)).job);
  assert.equal((await broker.health()).reservedRequests, 1);
});

test('signed Pi exchange adds shared Airplanes reports without any cloud provider request', async () => {
  let now = START; const store = storage(), keys = generateKeyPairSync('ed25519');
  const env = { ...ENV, SUPPLEMENTAL_FEED_PUBLIC_KEY: keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64') };
  const urls: string[] = [];
  const pool = new FlightPool({ storage: store, blockConcurrencyWhile: fn => fn() }, env, {
    now: () => now, sleep: async () => {}, fetch: (async url => {
      urls.push(String(url)); return Response.json({ now, ac: [] });
    }) as typeof fetch });
  const upload = async (airplanesResult?: unknown, valid = true) => {
    const body = JSON.stringify({ version: 1, sentAt: now, feeds: [], airplanesResult });
    return pool.fetch(new Request('https://pool/api/ingest/supplemental', { method: 'POST', body,
      headers: { 'X-ChopperCheck-Signature': valid ? sign(null, Buffer.from(body), keys.privateKey).toString('base64') : 'invalid' } }));
  };
  await pool.fetch(new Request('https://pool/api/flights?regions=north-sea'));
  assert.equal((await upload(undefined, false)).status, 401);
  const lease: any = await (await upload()).json();
  assert.ok(lease.airplanesJob);
  now += 10_000;
  await upload(result(lease.airplanesJob, now));
  const response: any = await (await pool.fetch(new Request('https://pool/api/flights?regions=north-sea'))).json();
  assert.ok(response.feeds.some((f: any) => f.source === 'airplanes.live' && f.ac[0]?.hex === '407abc'));
  assert.equal(store.values.get('supplemental-v1').airplanesResult, undefined);
  assert.ok(!urls.some(url => url.includes('api.airplanes.live')));
});

test('shared browser mode never calls Airplanes directly, including relay failures and 100 visitors', async () => {
  const urls: string[] = [];
  const fetcher = (async url => {
    urls.push(String(url)); return Response.json({ now: START, ac: [], source: 'airplanes.live' });
  }) as typeof fetch;
  await Promise.all(Array.from({ length: 100 }, () => fetchRegionSnapshot('north-sea',
    new AbortController().signal, fetcher, START, 'shared')));
  await assert.rejects(fetchRegionSnapshot('north-sea', new AbortController().signal,
    (async url => { urls.push(String(url)); return new Response('', { status: 503 }); }) as typeof fetch, START, 'shared'));
  assert.equal(urls.length, 101);
  assert.ok(urls.every(url => !url.includes('api.airplanes.live')));
});
