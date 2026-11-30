import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchHybridRadarTraffic, resetDirectCooldown } from '../src/services/radarService';
import { INSTALLATIONS_AND_AIRPORTS } from '../src/data/installationsAndAirports';
const facility = INSTALLATIONS_AND_AIRPORTS[0];
test.beforeEach(() => resetDirectCooldown());

test('regional snapshots preserve individual observation times, deduplicate and report partial coverage', async () => {
  const saved = globalThis.fetch; const now = Date.now();
  try {
    const requested: string[] = [];
    globalThis.fetch = async url => {
      if (String(url).includes('airplanes.live')) return new Response('', { status: 503 }); // relay path under test
      requested.push(new URL(String(url)).searchParams.get('regions')!);
      assert.ok(!String(url).includes('lat='));
      if (!String(url).includes('regions=uk-ireland')) return Response.json({ now, source: 'adsb.lol', ac: [] });
      return Response.json({ source: 'adsb.fi + adsb.lol', partial: true, feedAvailable: true, feeds: [
        { now: now - 2000, source: 'adsb.fi', ac: [{ hex: 'regional', flight: 'SRD948', t: 'S92', lat: 55, lon: -4, seen_pos: 1 }] },
        { now, source: 'adsb.lol', ac: [{ hex: 'regional', flight: 'SRD948', t: 'S92', lat: 54.9, lon: -4, seen_pos: 2 }] },
      ] });
    };
    const result = await fetchHybridRadarTraffic(56,-3,facility,0,false,undefined,{south:49.5,north:61.5,west:-11,east:8});
    assert.equal(result.flights.length, 1); assert.equal(result.flights[0].lat, 54.9);
    assert.equal(result.flights[0].observedAt, now - 2000); assert.equal(result.flights[0].provider, 'adsb.lol');
    assert.equal(result.partial, true); assert.equal(result.flights[0].helicopterOperator, 'HM Coastguard');
    assert.deepEqual(requested.sort(), ['north-sea', 'norway-central', 'south-uk', 'uk-ireland']);
  } finally { globalThis.fetch = saved; }
});

test('one failing region does not blank the map', async () => {
  const saved = globalThis.fetch; const now = Date.now();
  try {
    globalThis.fetch = async url => {
      if (String(url).includes('airplanes.live')) return new Response('', { status: 503 }); // relay path under test
      if (String(url).includes('regions=south-uk')) return new Response('upstream timeout', { status: 502 });
      if (String(url).includes('regions=north-sea')) throw new TypeError('Failed to fetch');
      return Response.json({ now, source: 'adsb.lol', ac: [{ hex: 'shown', flight: 'BHL12', t: 'S92', lat: 55, lon: -4, seen_pos: 1 }] });
    };
    const result = await fetchHybridRadarTraffic(56,-3,facility,0,false,undefined,{south:49.5,north:61.5,west:-11,east:8});
    assert.equal(result.flights.length, 1); assert.equal(result.feedAvailable, true); assert.equal(result.partial, true);
  } finally { globalThis.fetch = saved; }
});

test('all regions failing reports the feed as unavailable with a retry delay', async () => {
  const saved = globalThis.fetch;
  try {
    globalThis.fetch = async () => new Response('busy', { status: 429, headers: { 'Retry-After': '30' } });
    const result = await fetchHybridRadarTraffic(56,-3,facility,0,false,undefined,{south:49.5,north:61.5,west:-11,east:8});
    assert.equal(result.flights.length, 0); assert.equal(result.feedAvailable, false); assert.equal(result.retryAfterMs, 30_000);
  } finally { globalThis.fetch = saved; }
});

test('regions are requested one at a time, nearest first', async () => {
  const saved = globalThis.fetch; const now = Date.now();
  try {
    const order: string[] = []; let inFlight = 0, maxInFlight = 0;
    globalThis.fetch = async url => {
      if (String(url).includes('airplanes.live')) return new Response('', { status: 503 }); // relay path under test
      inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
      order.push(new URL(String(url)).searchParams.get('regions')!);
      await new Promise(resolve => setTimeout(resolve, 5));
      inFlight--;
      return Response.json({ now, source: 'adsb.lol', ac: [] });
    };
    await fetchHybridRadarTraffic(51.2,-1.5,facility,0,false,undefined,{south:49.5,north:61.5,west:-11,east:8});
    assert.equal(maxInFlight, 1); assert.equal(order[0], 'south-uk'); assert.equal(order.length, 4);
  } finally { globalThis.fetch = saved; }
});
