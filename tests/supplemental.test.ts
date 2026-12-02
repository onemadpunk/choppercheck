import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { FlightPool } from '../relay/src/flightPool';
import { readSupplemental, supplementalHealth, supplementRegion, type SupplementalState } from '../relay/src/supplemental';

const NOW = 1_800_000_000_000;
const keys = generateKeyPairSync('ed25519');
const publicKey = keys.publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const report = (over = {}) => ({ hex: '407abc', lat: 60, lon: -1, observedAt: NOW - 2000, t: 'S92', ...over });
const envelope = (sentAt = NOW) => ({ version: 1, sentAt, feeds: [{ source: 'adsbhub', collectedAt: sentAt - 1000,
  remainingCredits: 3996, ac: [report()] }] });
function upload(value: unknown, tamper = false) {
  const body = JSON.stringify(value);
  const signature = sign(null, Buffer.from(body), keys.privateKey).toString('base64');
  return new Request('https://pool/api/ingest/supplemental', { method: 'POST',
    body: tamper ? body + ' ' : body, headers: { 'X-ChopperCheck-Signature': signature } });
}
const request = () => new Request('https://pool/api/flights?regions=north-sea');
function context() {
  const data = new Map<string, unknown>();
  return { storage: { async get<T>(k: string) { return structuredClone(data.get(k)) as T | undefined; },
    async put(k: string, v: unknown) { data.set(k, structuredClone(v)); } },
    blockConcurrencyWhile: <T>(f: () => Promise<T>) => f() };
}

test('uploads require the configured key, authentic bytes and a recent signed timestamp', async () => {
  await assert.rejects(readSupplemental(upload(envelope()), undefined, NOW), /not configured/);
  await assert.rejects(readSupplemental(upload(envelope(), true), publicKey, NOW), /signature/);
  await assert.rejects(readSupplemental(upload(envelope(NOW - 31000)), publicKey, NOW), /envelope/);
  const accepted = await readSupplemental(upload(envelope()), publicKey, NOW);
  assert.equal(accepted.feeds[0].ac[0].observedAt, NOW - 2000);
});

test('invalid aircraft identifiers, future positions and unrelated fields never enter the buffer', async () => {
  const body = envelope();
  body.feeds[0].ac = [report({ hex: '1' }), report({ observedAt: NOW + 6000 }), report({ secret: 'never-publish', gs: null })];
  const state = await readSupplemental(upload(body), publicKey, NOW);
  assert.equal(state.feeds[0].ac.length, 1);
  assert.equal(state.feeds[0].ac[0].gs, undefined);
  assert.ok(!JSON.stringify(state).includes('never-publish'));
});

test('position age keeps growing across shared reads, restarts and collector loss', async () => {
  const ctx = context(); let now = NOW;
  const options = { now: () => now, fetch: (async () => new Response('', { status: 403 })) as typeof fetch };
  let pool = new FlightPool(ctx, { SUPPLEMENTAL_FEED_PUBLIC_KEY: publicKey }, options);
  assert.equal((await pool.fetch(upload(envelope()))).status, 200);
  assert.equal((await pool.fetch(upload(envelope()))).status, 409);
  let data: any = await (await pool.fetch(request())).json();
  assert.equal(data.feeds[0].ac[0].seen_pos, 2);
  now += 60_000;
  pool = new FlightPool(ctx, { SUPPLEMENTAL_FEED_PUBLIC_KEY: publicKey }, options);
  data = await (await pool.fetch(request())).json();
  assert.equal(data.feeds[0].ac[0].seen_pos, 62); // Cannot become a new live sighting.
  assert.equal(data.feedAvailable, false);
  now += 600_000;
  assert.equal((await pool.fetch(request())).status, 503);
});

test('additional feeds pool alongside current sources and respect configured circles', async () => {
  const state = await readSupplemental(upload(envelope()), publicKey, NOW);
  state.feeds[0].ac.push(report({ hex: '407abd', lat: 50, lon: 15 }));
  const base = { feeds: [{ source: 'existing', now: NOW, ac: [report({ r: 'G-TEST' })] }], feedAvailable: true };
  const body = supplementRegion(base, state, 'north-sea', NOW);
  assert.equal(body.feeds.length, 2);
  assert.equal(body.feeds[1].ac.length, 1);
  assert.equal(body.feeds[1].ac[0].r, 'G-TEST');
  assert.equal(body.feeds[1].ac[0].seen_pos, 2);
});

test('legacy signed batches discard OpenSky while retaining both free sources; invalid sources still fail', async () => {
  const body = { version: 1, sentAt: NOW, feeds: ['adsbhub', 'opensky', 'adsb.fi'].map(source => ({
    source, collectedAt: NOW, ac: [report()] })) };
  assert.deepEqual((await readSupplemental(upload(body), publicKey, NOW)).feeds.map(f => f.source), ['adsbhub', 'adsb.fi']);
  body.feeds[2].source = 'opensky';
  await assert.rejects(readSupplemental(upload(body), publicKey, NOW), /Invalid supplemental feed/);
  body.feeds[2].source = 'unapproved';
  await assert.rejects(readSupplemental(upload(body), publicKey, NOW), /Invalid supplemental feed/);
});

test('OpenSky-only legacy data cannot produce aircraft or healthy provider status', () => {
  const state: SupplementalState = { sentAt: NOW, receivedAt: NOW, feeds: [{
    source: 'opensky', collectedAt: NOW, ac: [report()],
  }] };
  assert.equal(supplementRegion(null, state, 'north-sea', NOW), null);
  assert.deepEqual(supplementalHealth(state, NOW).sources, {});
  assert.deepEqual(supplementalHealth(state, NOW).disabledSources, ['opensky']);
});

test('a restart purges stored OpenSky and an old collector cannot reintroduce it', async () => {
  const ctx = context();
  await ctx.storage.put('supplemental-v1', { sentAt: NOW - 10_000, receivedAt: NOW - 10_000,
    feeds: ['opensky', 'adsbhub', 'adsb.fi'].map(source => ({ source, collectedAt: NOW - 10_000, ac: [report()] })) });
  const pool = new FlightPool(ctx, { SUPPLEMENTAL_FEED_PUBLIC_KEY: publicKey }, { now: () => NOW,
    fetch: (async () => new Response('', { status: 403 })) as typeof fetch });
  let body: any = await (await pool.fetch(request())).json();
  assert.deepEqual(body.feeds.map((f: any) => f.source), ['adsbhub', 'adsb.fi']);
  const stored = await ctx.storage.get<SupplementalState>('supplemental-v1');
  assert.deepEqual(stored!.feeds.map(f => f.source), ['adsbhub', 'adsb.fi']);
  assert.equal((await pool.fetch(upload({ version: 1, sentAt: NOW, feeds: [{ source: 'opensky',
    collectedAt: NOW, ac: [report({ hex: 'abcdef' })] }] }))).status, 200);
  body = await (await pool.fetch(request())).json();
  assert.deepEqual(body.feeds.map((f: any) => f.source), ['adsbhub', 'adsb.fi']);
  assert.ok(body.feeds.every((f: any) => f.ac.every((a: any) => a.hex !== 'abcdef')));
});

test('adsb.fi cloud and Pi reports merge once by original time and keep other providers', async () => {
  const state = await readSupplemental(upload({ version: 1, sentAt: NOW, feeds: [{ source: 'adsb.fi',
    collectedAt: NOW - 30_000, ac: [report({ observedAt: NOW - 90_000 }), report({ hex: '407abd', observedAt: NOW - 35_000 })] }] }), publicKey, NOW);
  const base = { now: NOW - 5_000, unavailableSources: ['adsb.fi', 'another'], partial: true,
    feeds: [{ source: 'adsb.fi', now: NOW - 5_000, ac: [{ hex: '407abc', lat: 60, lon: -2, seen_pos: 1, r: 'G-TEST' }] },
      { source: 'other', now: NOW, ac: [] }], feedAvailable: true };
  const answer = supplementRegion(base, state, 'north-sea', NOW);
  assert.equal(answer.feeds.filter((f: any) => f.source === 'adsb.fi').length, 1);
  const fi = answer.feeds.find((f: any) => f.source === 'adsb.fi');
  assert.equal(fi.ac.length, 2);
  assert.equal(fi.ac.find((a: any) => a.hex === '407abc').seen_pos, 6);
  assert.equal(fi.ac.find((a: any) => a.hex === '407abc').lon, -2);
  assert.equal(fi.ac.find((a: any) => a.hex === '407abc').t, 'S92');
  assert.equal(fi.ac.find((a: any) => a.hex === '407abd').seen_pos, 35);
  assert.deepEqual(answer.unavailableSources, ['another']);
  const later = supplementRegion(null, state, 'north-sea', NOW + 60_000);
  assert.equal(later.feeds[0].ac[1].seen_pos, 95);
  assert.equal(later.feedAvailable, false);
  state.feeds[0].collectedAt = NOW - 120_000;
  const cloudOnlyHealthy = supplementRegion(base, state, 'north-sea', NOW);
  assert.deepEqual(cloudOnlyHealthy.unavailableSources, ['another']);
});

test('a failed supplemental write leaves the existing aircraft collector usable', async () => {
  const ctx = context(); const put = ctx.storage.put;
  ctx.storage.put = async (key, value) => { if (key === 'supplemental-v1') throw new Error('write failed'); await put(key, value); };
  const pool = new FlightPool(ctx, { SUPPLEMENTAL_FEED_PUBLIC_KEY: publicKey }, { now: () => NOW,
    fetch: (async () => Response.json({ now: NOW, ac: [] })) as typeof fetch });
  assert.equal((await pool.fetch(upload(envelope()))).status, 503);
  assert.equal((await pool.fetch(request())).status, 200);
});
