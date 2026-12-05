import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { RadixwaveTrial } from '../relay/src/radixwaveTrial';
import { FlightPool } from '../relay/src/flightPool';
import worker from '../relay/src/index';
import type { Env } from '../relay/src/relay';

const START = Date.parse('2026-12-04T10:00:00Z');
const ENV: Env = { RADIXWAVE_API_KEY: 'private-test-key', RADIXWAVE_TRANSPORT: 'pi',
  RADIXWAVE_TRIAL_START: '2026-12-03T18:00:00Z', RADIXWAVE_TRIAL_UNTIL: '2027-01-01T00:00:00Z' };
const usage = (units = 6, plan = 'free') => ({ usage: { plan, units, unit_quota: 25000, overage_billed: false }, limits: { maximum_rest_aircraft: 250 } });
const data = (now: number, more = {}) => ({ now, aircraft: [{ hex: '407abc', flight: 'TEST-PI', t: 'S92',
  lat: 60, lon: -1, alt_baro: 2000, seen_pos: 4, gs: 130, track: 90, ...more }] });
function storage() {
  const values = new Map<string, any>();
  return { values, async get<T>(key: string) { return structuredClone(values.get(key)) as T | undefined; },
    async put(key: string, value: unknown) { values.set(key, structuredClone(value)); } };
}
const noCloud = (async () => { throw new Error('Pi transport must not query the provider from Cloudflare'); }) as typeof fetch;

async function nightScout() {
  let now = Date.parse('2026-12-04T22:00:00Z');
  const store = storage(), env: Env = { ...ENV, RADIXWAVE_UNUSED_QUOTA_BURST: 'true', RADIXWAVE_NIGHT_SCOUT: 'true' };
  const trial = new RadixwaveTrial(store, env, noCloud, () => now);
  await trial.getSnapshot('north-sea');
  const check = (await trial.exchangePi(undefined)).job!;
  now += 10_000; await trial.exchangePi({ jobId: check.id, status: 200, body: usage() });
  now += 10_000; const first = (await trial.exchangePi(undefined)).job!;
  now += 10_000; await trial.exchangePi({ jobId: first.id, status: 200, body: data(now) });
  return { trial, store, env, now: () => now, set: (time: number) => { now = time; } };
}

test('one global scout minute rotates the two active offshore areas, including after restart', async () => {
  const x = await nightScout(); let trial = x.trial;
  assert.equal((await trial.health()).nightScout.mode, 'scout');
  assert.equal((await trial.health()).nextRequestAt, x.now() + 50_000);
  await trial.getSnapshot('norway-central');
  assert.equal((await trial.exchangePi(undefined)).job, null);
  x.set((await trial.health()).nextRequestAt);
  trial = new RadixwaveTrial(x.store, x.env, noCloud, x.now);
  const second = (await trial.exchangePi(undefined)).job!;
  assert.equal(second.area, 'norwegian-sea');
  assert.equal((await trial.health()).nextRequestAt, x.now() + 60_000);
  x.set(x.now() + 10_000);
  await trial.exchangePi({ jobId: second.id, status: 200, body: data(x.now(), { lat: 65, lon: 7 }) });
  x.set((await trial.health()).nextRequestAt);
  await trial.getSnapshot('north-sea'); await trial.getSnapshot('norway-central');
  const third = (await trial.exchangePi(undefined)).job!;
  assert.equal(third.area, 'north-sea');
  assert.equal((await trial.health()).reservedUnits, 3);
});

test('validated browser comparison enables shared ten-second follow-up; 100 viewers and restarts cannot multiply leases', async () => {
  const x = await nightScout();
  const positives = await Promise.all(Array.from({ length: 100 }, () => x.trial.reportCoverage('north-sea', ['407abc'])));
  assert.ok(positives.every(count => count === 1));
  assert.equal((await x.trial.health()).nightScout.additionalReports, 1);
  assert.equal((await x.trial.health()).nightScout.targetGlobalIntervalSeconds, 10);
  const trial = new RadixwaveTrial(x.store, x.env, noCloud, x.now);
  const replies = await Promise.all(Array.from({ length: 100 }, () => trial.exchangePi(undefined)));
  assert.equal(replies.filter(r => r.job).length, 1);
  assert.equal((await trial.health()).reservedUnits, 2);
  const job = replies.find(r => r.job)!.job!;
  x.set(x.now() + 10_000);
  await trial.exchangePi({ jobId: job.id, status: 200, body: data(x.now()) });
  // The positive hint expires even if no viewer sends a later comparison; an empty result cannot sustain fast mode.
  x.set(x.now() + 40_000);
  assert.equal((await trial.health()).nightScout.additionalReports, 0);
  assert.equal((await trial.health()).nightScout.targetGlobalIntervalSeconds, 60);
});

test('forged, stale, ground, unknown-altitude and relay-duplicate nominations cannot enable fast collection', async () => {
  const x = await nightScout();
  assert.equal(await x.trial.reportCoverage('north-sea', ['abcdef']), 0);
  assert.equal(await x.trial.reportCoverage('norway-central', ['407abc']), 0);
  assert.equal(await x.trial.reportCoverage('north-sea', ['407abc'], [{ now: x.now(), ac: data(x.now()).aircraft }]), 0);
  const next = (await x.trial.health()).nextRequestAt;
  x.set(x.now() + 50_000);
  assert.equal(await x.trial.reportCoverage('north-sea', ['407abc']), 0);
  const job = (await x.trial.exchangePi(undefined)).job!;
  x.set(x.now() + 10_000);
  await x.trial.exchangePi({ jobId: job.id, status: 200, body: data(x.now(), { alt_baro: 'ground' }) });
  assert.equal(await x.trial.reportCoverage('north-sea', ['407abc']), 0);
  assert.equal((await x.trial.health()).nextRequestAt, next + 60_000);
  x.set((await x.trial.health()).nextRequestAt); await x.trial.getSnapshot('north-sea');
  const unknown = (await x.trial.exchangePi(undefined)).job!;
  x.set(x.now() + 10_000);
  await x.trial.exchangePi({ jobId: unknown.id, status: 200, body: data(x.now(), { alt_baro: undefined }) });
  assert.equal(await x.trial.reportCoverage('north-sea', ['407abc']), 0);
});

test('coverage hints cannot shorten provider backoff or revive idle demand', async () => {
  const x = await nightScout();
  await x.trial.reportCoverage('north-sea', ['407abc']);
  const job = (await x.trial.exchangePi(undefined)).job!;
  x.set(x.now() + 10_000);
  await x.trial.exchangePi({ jobId: job.id, status: 429, retryAfter: 180, body: {} });
  const deadline = (await x.trial.health()).nextRequestAt;
  await x.trial.reportCoverage('north-sea', ['407abc']);
  assert.equal((await x.trial.health()).nextRequestAt, deadline);
  assert.ok(deadline >= x.now() + 180_000);
  assert.equal((await x.trial.exchangePi(undefined)).job, null);
  x.set(deadline + 1);
  assert.equal(await x.trial.reportCoverage('north-sea', ['407abc']), 0);
  assert.deepEqual((await x.trial.health()).activeAreas, []);
  assert.equal((await x.trial.exchangePi(undefined)).job, null);
});

test('browser control bypasses the edge flight cache and reaches the same durable coordinator without reserving another unit', async () => {
  const x = await nightScout();
  const pool = new FlightPool({ storage: x.store, blockConcurrencyWhile: fn => fn() }, x.env,
    { now: x.now, fetch: noCloud, sleep: async () => {} });
  const env: Env = { ...x.env, FLIGHT_POOL: { idFromName: name => { assert.equal(name, 'all-regions-v1'); return name; },
    get: () => ({ fetch: request => pool.fetch(request) }) } };
  const response = await worker.fetch(new Request('https://relay/api/coverage-hint', { method: 'POST',
    headers: { Origin: 'https://choppercheck.com' }, body: JSON.stringify({ region: 'north-sea', hexes: ['407abc'] }) }), env);
  assert.equal(response.status, 200); assert.equal((await response.json()).accepted, 1);
  const health: any = await (await pool.fetch(new Request('https://pool/health'))).json();
  assert.equal(health.radixwaveTrial.reservedUnits, 1);
  assert.equal(health.radixwaveTrial.nightScout.additionalReports, 1);
});

test('disabling bursts keeps the minute scout even when a valid additional helicopter is nominated', async () => {
  const x = await nightScout();
  const trial = new RadixwaveTrial(x.store, { ...x.env, RADIXWAVE_UNUSED_QUOTA_BURST: undefined }, noCloud, x.now);
  assert.equal(await trial.reportCoverage('north-sea', ['407abc']), 1);
  const health = await trial.health();
  assert.equal(health.nightScout.mode, 'scout'); assert.equal(health.nightScout.targetGlobalIntervalSeconds, 60);
  assert.equal(health.nextRequestAt, x.now() + 50_000);
  assert.equal((await trial.exchangePi(undefined)).job, null);
});

test('public cadence describes the shared deadline without spending quota or exposing private policy data', async () => {
  const x = await nightScout();
  const before = (await x.trial.health()).reservedUnits;
  const cadence = (await x.trial.publicCadence('north-sea'))!;
  assert.equal(cadence.state,'scheduled'); assert.equal(cadence.mode,'scout');
  assert.equal(cadence.targetIntervalSeconds,60);
  assert.equal(cadence.nextSharedCheckAt,(await x.trial.health()).nextRequestAt);
  assert.equal((await x.trial.health()).reservedUnits,before);
  assert.equal(await x.trial.publicCadence('south-uk'),null);
  assert.ok(!JSON.stringify(cadence).includes('private-test-key'));
  assert.ok(!JSON.stringify(cadence).includes('unitCeiling'));
  const expired = new RadixwaveTrial(x.store,x.env,noCloud,()=>Date.parse(ENV.RADIXWAVE_TRIAL_UNTIL!));
  assert.equal(await expired.publicCadence('north-sea'),null);
});

test('unused-quota burst keeps fresh regional reports while 100 viewers still share one persisted lease', async () => {
  let now = START; const store = storage(), env: Env = { ...ENV, RADIXWAVE_UNUSED_QUOTA_BURST: 'true' };
  let trial = new RadixwaveTrial(store, env, noCloud, () => now);
  await trial.getSnapshot('north-sea');
  const check = (await trial.exchangePi(undefined)).job!;
  now += 10_000; await trial.exchangePi({ jobId: check.id, status: 200, body: usage() });
  now += 10_000; const first = (await trial.exchangePi(undefined)).job!;
  assert.equal((await trial.health()).nextRequestAt, now + 10_000);
  await Promise.all(Array.from({ length: 100 }, () => trial.getSnapshot('norway-central')));
  now += 10_000;
  const second = (await trial.exchangePi({ jobId: first.id, status: 200, body: data(now - 5000) })).job!;
  assert.equal(second.area, 'norwegian-sea');
  assert.equal((await trial.getSnapshot('north-sea'))?.ac[0].seen_pos, 4);
  assert.equal((await trial.health()).reservedUnits, 2);
  trial = new RadixwaveTrial(store, env, noCloud, () => now);
  assert.equal((await trial.health()).unusedQuotaBurst.active, true);
  const replies = await Promise.all(Array.from({ length: 100 }, () => trial.exchangePi(undefined)));
  assert.ok(replies.every(reply => !reply.job));
  now += 10_000;
  const third = (await trial.exchangePi({ jobId: second.id, status: 200,
    body: data(now - 5000, { lat: 65, lon: 7 }) })).job!;
  assert.equal(third.area, 'north-sea');
  const north = (await trial.getSnapshot('north-sea'))!;
  assert.equal(now - north.now + north.ac[0].seen_pos * 1000, 19_000);
  assert.ok((await trial.getSnapshot('norway-central'))?.ac.length);
  assert.equal((await trial.health()).unitCeiling, 23994);
  assert.equal((await trial.health()).reservedUnits, 3);
});

test('Pi jobs require offshore demand and verified Free allowance; each lease is delivered once globally', async () => {
  let now = START; const store = storage(), trial = new RadixwaveTrial(store, ENV, noCloud, () => now);
  assert.equal((await trial.exchangePi(undefined)).job, null);
  await trial.getSnapshot('south-uk');
  assert.equal((await trial.exchangePi(undefined)).job, null);
  await Promise.all(Array.from({ length: 100 }, () => trial.getSnapshot('north-sea')));
  const replies = await Promise.all(Array.from({ length: 100 }, () => trial.exchangePi(undefined)));
  assert.equal(replies.filter(r => r.job).length, 1);
  const check = replies.find(r => r.job)!.job!;
  assert.equal(check.path, '/v1/usage');
  assert.equal((await trial.health()).reservedUnits, 0);
  now += 10_000;
  await trial.exchangePi({ jobId: check.id, status: 200, body: usage() });
  now += 10_000;
  const request = (await trial.exchangePi(undefined)).job!;
  assert.match(request.path, /bbox=56.8,62.5,-5.5,6.5&limit=250$/);
  assert.equal((await trial.health()).reservedUnits, 1);
  assert.equal((await trial.health()).unitCeiling, 23994);
  now += 10_000;
  await trial.exchangePi({ jobId: request.id, status: 200, body: data(now - 5000) });
  const snapshot = await trial.getSnapshot('north-sea');
  assert.equal(snapshot?.ac[0].seen_pos, 4);
  assert.equal(snapshot?.now, now - 5000);
  assert.equal(snapshot?.source, 'radixwave');
  assert.ok(!JSON.stringify(await trial.health()).includes('private-test-key'));
});

test('leases, reservations and accepted snapshots survive restart without replaying a provider query', async () => {
  let now = START; const store = storage(); let trial = new RadixwaveTrial(store, ENV, noCloud, () => now);
  await trial.getSnapshot('north-sea');
  const check = (await trial.exchangePi(undefined)).job!;
  now += 10_000;
  trial = new RadixwaveTrial(store, ENV, noCloud, () => now);
  assert.equal((await trial.exchangePi(undefined)).job, null);
  await trial.exchangePi({jobId: check.id, status: 200, body: usage()});
  now += 10_000;
  await trial.getSnapshot('north-sea');
  const job = (await trial.exchangePi(undefined)).job!;
  trial = new RadixwaveTrial(store, ENV, noCloud, () => now);
  assert.equal((await trial.exchangePi(undefined)).job, null);
  now += 10_000;
  await trial.exchangePi({jobId: job.id, status: 200, body: data(now)});
  assert.equal((await trial.health()).reservedUnits, 1);
  trial = new RadixwaveTrial(store, ENV, noCloud, () => now);
  assert.equal((await trial.getSnapshot('north-sea'))?.ac.length, 1);
});

test('both offshore areas share the cadence while keeping their own original snapshot times', async () => {
  let now = START; const trial = new RadixwaveTrial(storage(), ENV, noCloud, () => now);
  await trial.getSnapshot('north-sea'); const check = (await trial.exchangePi(undefined)).job!;
  now += 10_000; await trial.exchangePi({jobId: check.id, status: 200, body: usage()});
  now += 10_000; const ns = (await trial.exchangePi(undefined)).job!;
  now += 10_000; await trial.exchangePi({jobId: ns.id, status: 200, body: data(now)});
  const observed = now - 4000;
  now = (await trial.health()).nextRequestAt + 1;
  await trial.getSnapshot('north-sea'); await trial.getSnapshot('norway-central');
  const no = (await trial.exchangePi(undefined)).job!;
  assert.equal(no.area, 'norwegian-sea');
  now += 10_000; await trial.exchangePi({jobId: no.id, status: 200, body: data(now, {hex: '478610', lat: 65, lon: 7})});
  const old = (await trial.getSnapshot('north-sea'))!;
  assert.equal(old.ac[0].lat, 60);
  assert.equal(old.now - old.ac[0].seen_pos * 1000, observed);
  assert.equal((await trial.getSnapshot('norway-central'))?.ac[0].lat, 65);
  assert.equal((await trial.health()).reservedUnits, 2);
});

test('recent offshore demand survives object eviction until its short idle expiry', async () => {
  let now = START; const store = storage(); let trial = new RadixwaveTrial(store, ENV, noCloud, () => now);
  await trial.getSnapshot('north-sea');
  const check = (await trial.exchangePi(undefined)).job!;
  now += 10_000; await trial.exchangePi({jobId: check.id, status: 200, body: usage()});
  now += 10_000; const first = (await trial.exchangePi(undefined)).job!;
  now += 10_000; await trial.exchangePi({jobId: first.id, status: 200, body: data(now)});
  now = (await trial.health()).nextRequestAt + 1;
  trial = new RadixwaveTrial(store, ENV, noCloud, () => now);
  assert.deepEqual((await trial.health()).activeAreas, ['north-sea']);
  const next = (await trial.exchangePi(undefined)).job!;
  assert.equal(next.area, 'north-sea');
  assert.equal((await trial.health()).reservedUnits, 2);
  now += 10_000; await trial.exchangePi({jobId: next.id, status: 200, body: data(now)});
  now = START + 180_000;
  trial = new RadixwaveTrial(store, ENV, noCloud, () => now);
  assert.deepEqual((await trial.health()).activeAreas, []);
  assert.equal((await trial.exchangePi(undefined)).job, null);
});

test('late, unknown and repeated results cannot create or renew observations, and failed leases remain charged', async () => {
  let now = START; const trial = new RadixwaveTrial(storage(), ENV, noCloud, () => now);
  await trial.getSnapshot('north-sea');
  const check = (await trial.exchangePi(undefined)).job!;
  now += 10_000; await trial.exchangePi({jobId: check.id, status: 200, body: usage()});
  now += 10_000; const job = (await trial.exchangePi(undefined)).job!;
  now = job.expiresAt + 1;
  assert.equal((await trial.exchangePi({jobId: job.id, status: 200, body: data(now)})).job, null);
  assert.equal(await trial.getSnapshot('north-sea'), null);
  assert.equal((await trial.health()).reservedUnits, 1);
  assert.match((await trial.health()).lastResult, /expired/);
  const fake = {jobId: '00000000-0000-0000-0000-000000000000', status: 200, body: data(now)};
  await trial.exchangePi(fake);
  assert.equal(await trial.getSnapshot('north-sea'), null);
});

test('paid plans, exhausted allowance, storage failure and expiry cannot issue aircraft jobs', async () => {
  for (const body of [usage(6, 'developer'), usage(24000)]) {
    let now = START; const trial = new RadixwaveTrial(storage(), ENV, noCloud, () => now);
    await trial.getSnapshot('north-sea'); const job = (await trial.exchangePi(undefined)).job!;
    now += 10_000; await trial.exchangePi({jobId: job.id, status: 200, body});
    now += 2000; assert.equal((await trial.exchangePi(undefined)).job, null);
    assert.equal((await trial.health()).reservedUnits, 0);
  }
  const store = storage(); store.put = async () => { throw new Error('Storage unavailable'); };
  const trial = new RadixwaveTrial(store, ENV, noCloud, () => START);
  await trial.getSnapshot('north-sea'); assert.equal((await trial.exchangePi(undefined)).job, null);
  const expired = new RadixwaveTrial(storage(), ENV, noCloud, () => Date.parse(ENV.RADIXWAVE_TRIAL_UNTIL!));
  assert.equal((await expired.exchangePi(undefined)).job, null);
});

test('only signed uploads receive jobs or supply results; unrelated feeds continue and raw results are not stored as supplemental data', async () => {
  let now = START; const store = storage();
  const keys = generateKeyPairSync('ed25519');
  const key = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
  const pool = new FlightPool({storage: store, blockConcurrencyWhile: fn => fn()}, {...ENV, SUPPLEMENTAL_FEED_PUBLIC_KEY: key}, {
    now: () => now, fetch: (async () => Response.json({now, ac: []})) as typeof fetch, sleep: async () => {},
  });
  const upload = async (radixwaveResult?: unknown, valid = true) => {
    const body = JSON.stringify({version: 1, sentAt: now, feeds: [{source: 'adsbhub', collectedAt: now,
      ac: [{hex: '406683', lat: 60, lon: -1, observedAt: now, t: 'S92'}]}], radixwaveResult});
    return pool.fetch(new Request('https://pool/api/ingest/supplemental', {method: 'POST', body,
      headers: {'X-ChopperCheck-Signature': valid ? sign(null, Buffer.from(body), keys.privateKey).toString('base64') : 'invalid'}}));
  };
  await pool.fetch(new Request('https://pool/api/flights?regions=north-sea'));
  assert.equal((await upload(undefined, false)).status, 401);
  const check: any = await (await upload()).json(); assert.equal(check.radixwaveJob.path, '/v1/usage');
  now += 10_000; await upload({jobId: check.radixwaveJob.id, status: 200, body: usage()});
  now += 10_000; const job: any = await (await upload()).json(); assert.ok(job.radixwaveJob.area);
  now += 10_000; await upload({jobId: job.radixwaveJob.id, status: 200, body: data(now)});
  const flights: any = await (await pool.fetch(new Request('https://pool/api/flights?regions=north-sea'))).json();
  assert.ok(flights.feeds.some((f: any) => f.source === 'radixwave' && f.ac.some((a: any) => a.hex === '407abc')));
  assert.ok(flights.feeds.some((f: any) => f.source === 'adsbhub' && f.ac.some((a: any) => a.hex === '406683')));
  assert.equal(store.values.get('supplemental-v1').radixwaveResult, undefined);
});
