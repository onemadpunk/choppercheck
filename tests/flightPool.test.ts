import test from 'node:test';
import assert from 'node:assert/strict';
import { FlightPool } from '../relay/src/flightPool';

const START = 1_800_000_000_000;
const request = (region = 'north-sea') => new Request('https://pool/api/flights?regions=' + region);
function storage() {
  const data = new Map<string, unknown>();
  return {
    storage: {
      async get<T>(key: string): Promise<T | undefined> { return structuredClone(data.get(key)) as T | undefined; },
      async put<T>(key: string, value: T) { data.set(key, structuredClone(value)); },
    },
    blockConcurrencyWhile: <T>(callback: () => Promise<T>) => callback(),
  };
}

test('100 visitors share one collection and each can read their complete pooled response', async () => {
  const calls: string[] = [];
  const pool = new FlightPool(storage(), { FLYITALY_API_KEY: 'not-a-real-key' }, { now: () => START,
    fetch: (async (url: any) => {
      calls.push(String(url));
      await new Promise(resolve => setTimeout(resolve, 5));
      return Response.json({ now: START, ac: [{ hex: new URL(String(url)).hostname, lat: 60, lon: 1, seen_pos: 1 }] });
    }) as typeof fetch,
  });
  const responses = await Promise.all(Array.from({ length: 100 }, () => pool.fetch(request())));
  const bodies = await Promise.all(responses.map(response => response.json()));
  assert.equal(calls.length, 4);
  assert.equal(calls.filter(url => url.includes('flyitalyadsb')).length, 1);
  for (const body of bodies) assert.equal(body.feeds.length, 4);
  await pool.fetch(request());
  assert.equal(calls.length, 4);
});

test('completed cache, adsb.lol reuse and failed-source cooldown survive object restart', async () => {
  const ctx = storage();
  let now = START;
  const calls: string[] = [];
  const options = { now: () => now, fetch: (async (input: any) => {
    const url = String(input); calls.push(url);
    if (url.includes('opendata.adsb.fi')) return new Response('', { status: 403 });
    return Response.json({ now, ac: [] }, { headers: { 'X-FIA-Limit-Per-Min': '300', 'X-FIA-Quota-Month': '10000000' } });
  }) as typeof fetch };
  await new FlightPool(ctx, { FLYITALY_API_KEY: 'fake' }, options).fetch(request());
  assert.equal(calls.length, 4);
  let pool = new FlightPool(ctx, { FLYITALY_API_KEY: 'fake' }, options);
  await pool.fetch(request());
  assert.equal(calls.length, 4);
  now += 20_000;
  pool = new FlightPool(ctx, { FLYITALY_API_KEY: 'fake' }, options);
  const body: any = await (await pool.fetch(request())).json();
  assert.equal(calls.filter(url => url.includes('adsb.lol')).length, 1);
  assert.equal(calls.filter(url => url.includes('opendata.adsb.fi')).length, 1);
  assert.equal(calls.filter(url => url.includes('flyitalyadsb')).length, 2);
  assert.ok(body.feeds.some((feed: any) => feed.source === 'adsb.lol'));
});

test('different regions reserve separate one-second slots for adsb.fi and airplanes.live', async () => {
  const waits: number[] = [];
  const calls: string[] = [];
  const pool = new FlightPool(storage(), {}, { now: () => START, sleep: async ms => { waits.push(ms); },
    fetch: (async (url: any) => { calls.push(String(url)); return Response.json({ now: START, ac: [] }); }) as typeof fetch,
  });
  await Promise.all(['north-sea', 'uk-ireland', 'south-uk'].map(region => pool.fetch(request(region))));
  assert.equal(calls.filter(url => url.includes('opendata.adsb.fi')).length, 3);
  assert.deepEqual(waits.sort((a, b) => a - b), [1_100, 1_100, 2_200, 2_200]);
});

test('health reports actual collector outcomes and only whitelisted quota headers', async () => {
  const pool = new FlightPool(storage(), { FLYITALY_API_KEY: 'secret-never-publish' }, { now: () => START,
    fetch: (async () => Response.json({ now: START, ac: [] }, { headers: {
      'X-FIA-Plan': 'feeder', 'X-FIA-Used-Month': '123', 'X-Secret': 'hidden',
    } })) as typeof fetch,
  });
  await pool.fetch(request());
  const body: any = await (await pool.fetch(new Request('https://pool/health'))).json();
  assert.equal(body.coordinator, 'global');
  assert.equal(body.lastResult.flyitalyadsb.quota['X-FIA-Plan'], 'feeder');
  assert.equal(body.lastResult.flyitalyadsb.quota['X-FIA-Used-Month'], '123');
  assert.ok(!JSON.stringify(body).includes('secret-never-publish'));
  assert.ok(!JSON.stringify(body).includes('hidden'));
});

test('a storage failure cannot silently bypass the global collector or repeatedly recollect', async () => {
  const ctx = storage();
  ctx.storage.put = async () => { throw new Error('storage unavailable'); };
  let calls = 0;
  const pool = new FlightPool(ctx, { FLYITALY_API_KEY: 'fake' }, { now: () => START,
    fetch: (async () => { calls++; return Response.json({ now: START, ac: [] }); }) as typeof fetch });
  await assert.rejects(pool.fetch(request()), /storage unavailable/);
  const afterFailure = await pool.fetch(request());
  assert.equal(afterFailure.status, 503);
  assert.equal(calls, 4);
});

test('storage recovery saves existing source state before collecting again', async () => {
  const ctx = storage();
  const put = ctx.storage.put;
  let failing = true, now = START, calls = 0;
  ctx.storage.put = async (key, value) => { if (failing) throw new Error('daily storage limit'); await put(key, value); };
  const pool = new FlightPool(ctx, { FLYITALY_API_KEY: 'fake' }, { now: () => now,
    fetch: (async () => { calls++; return Response.json({ now, ac: [] }); }) as typeof fetch });
  await assert.rejects(pool.fetch(request()), /daily storage limit/);
  failing = false;
  now += 30_000;
  assert.equal((await pool.fetch(request())).status, 503);
  assert.equal(calls, 4);
  now += 31_000;
  assert.equal((await pool.fetch(request())).status, 200);
  // Anonymous adsb.lol remains on its persisted ten-minute interval.
  assert.equal(calls, 7);
});
