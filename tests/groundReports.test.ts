import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyLiveAircraft, advanceAircraftPositionsSmoothly, annotateTurnbacks, fetchHybridRadarTraffic, resetDirectCooldown, resetIdentities } from '../src/services/radarService';
import { rememberAircraftReports, LAST_SEEN_LIMIT_MS } from '../src/utils/aircraftMemory';
import { INSTALLATIONS_AND_AIRPORTS } from '../src/data/installationsAndAirports';
import type { AircraftTarget } from '../src/types/radar';

const facility = INSTALLATIONS_AND_AIRPORTS[0];
const raw = { hex: '407abc', flight: 'TESTGROUND', r: 'G-TEST', t: 'S92', lat: 59.8, lon: -1, alt_baro: 'ground' as const, gs: 50, track: 90, seen_pos: 2 };
const now = 1_800_000_000_000;

test('explicit ground reports keep actual positions and age without movement or airborne turnbacks', () => {
  const report = classifyLiveAircraft(raw, facility, now, 'test', now)!;
  assert.equal(report.onGround, true); assert.equal(report.isRotary, true);
  assert.equal(report.observedAt, now - 2000); assert.equal(report.altitudeReported, false);
  assert.equal(report.destinationCode, 'Unknown'); assert.equal(report.etaToRefMinutes, null);
  assert.deepEqual(report.trail, []);
  const advanced = advanceAircraftPositionsSmoothly([report], 2, facility, now + 10_000)[0];
  assert.equal(advanced.lat, raw.lat); assert.equal(advanced.lon, raw.lon);
  assert.equal(advanced.observedAt, report.observedAt); assert.equal(advanced.source, 'live_adsb');
  assert.equal(annotateTurnbacks([{ ...report, altitudeReported: true }])[0].turnback, undefined);
});

test('zero altitude and speed do not invent ground status; ground transmitters remain excluded', () => {
  assert.equal(classifyLiveAircraft({ ...raw, alt_baro: 0, gs: 0 }, facility, now, 'test', now)?.onGround, false);
  assert.equal(classifyLiveAircraft({ ...raw, category: 'C1' }, facility, now, 'test', now), null);
});

test('latest ground status supersedes airborne data, ages in place and is replaced by a newer departure', () => {
  const memory = new Map<string, AircraftTarget>();
  const ground = classifyLiveAircraft(raw, facility, now, 'test', now)!;
  const air = { ...ground, onGround: false, observedAt: now - 5000 };
  let result = rememberAircraftReports(memory, [air, ground], now);
  assert.equal(result.fresh.length, 0); assert.equal(result.lastSeen.length, 0); assert.equal(result.groundReports.length, 1);
  result = rememberAircraftReports(memory, [air], now + 90_000);
  assert.equal(result.fresh.length, 0); assert.equal(result.groundReports[0].observedAt, ground.observedAt);
  assert.equal(result.groundReports[0].lat, raw.lat); assert.equal(result.groundReports[0].lon, raw.lon);
  result = rememberAircraftReports(memory, [{ ...air, observedAt: now + 91_000 }], now + 91_000);
  assert.equal(result.fresh.length, 1); assert.equal(result.groundReports.length, 0);
  assert.deepEqual(rememberAircraftReports(memory, [], now + 91_000 + LAST_SEEN_LIMIT_MS + 1), { fresh: [], lastSeen: [], groundReports: [] });
});

test('equal-time ground reports cannot be changed back to airborne by arrival order', () => {
  const ground = classifyLiveAircraft(raw, facility, now, 'test', now)!;
  const result = rememberAircraftReports(new Map(), [ground, { ...ground, onGround: false }], now);
  assert.equal(result.fresh.length, 0); assert.equal(result.groundReports.length, 1);
});

test('regional pooling separates fresh ground from airborne and keeps the newest state across providers', async () => {
  const saved = globalThis.fetch;
  try {
    for (const [airAge, groundAge, expectedGround] of [[10, 2, true], [1, 20, false], [2, 2, true]] as const) {
      resetDirectCooldown(); resetIdentities(); const stamp = Date.now();
      globalThis.fetch = async url => String(url).includes('airplanes.live')
        ? Response.json({ now: stamp, ac: [{ ...raw, alt_baro: 2000, seen_pos: airAge }] })
        : Response.json({ feedAvailable: true, feeds: [{ source: 'other', now: stamp, ac: [{ ...raw, t: undefined, seen_pos: groundAge }] }] });
      const result = await fetchHybridRadarTraffic(58.7, -0.5, facility, 0, false);
      assert.equal(result.flights.length, expectedGround ? 0 : 1);
      assert.equal(result.groundFlights?.length, expectedGround ? 1 : 0);
      assert.equal(result.liveCount, expectedGround ? 0 : 1);
      if (expectedGround) assert.equal(result.groundFlights?.[0].typeCode, 'S92');
    }
  } finally { globalThis.fetch = saved; resetDirectCooldown(); resetIdentities(); }
});
