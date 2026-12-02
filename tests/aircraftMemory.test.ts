import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyLiveAircraft, advanceAircraftPositionsSmoothly, annotateTurnbacks } from '../src/services/radarService';
import { rememberAircraftReports, LAST_SEEN_LIMIT_MS } from '../src/utils/aircraftMemory';
import { INSTALLATIONS_AND_AIRPORTS } from '../src/data/installationsAndAirports';
import type { AircraftTarget } from '../src/types/radar';
const now = 1_800_000_000_000;
const facility = INSTALLATIONS_AND_AIRPORTS[0];
const raw = { hex: 'retained-test', r: 'TEST', flight: 'TEST1', t: 'S92', lat: 60, lon: 1, seen_pos: 0, gs: 120, track: 90, alt_baro: 2000 };

test('a report moves from live to last-seen without movement, timestamp changes or live reuse', () => {
  const report = classifyLiveAircraft(raw, facility, now, 'test', now)!;
  const memory = new Map<string, AircraftTarget>();
  let result = rememberAircraftReports(memory, [report], now);
  assert.equal(result.fresh.length, 1); assert.equal(result.lastSeen.length, 0);
  result = rememberAircraftReports(memory, [], now + 46_000);
  assert.equal(result.fresh.length, 0); assert.equal(result.lastSeen.length, 1);
  assert.equal(result.lastSeen[0].lat, raw.lat); assert.equal(result.lastSeen[0].lon, raw.lon);
  assert.equal(result.lastSeen[0].observedAt, now);
  assert.deepEqual(advanceAircraftPositionsSmoothly(result.lastSeen, 2, facility, now + 46_000), []);
  assert.deepEqual(annotateTurnbacks(result.fresh), []);
  assert.deepEqual(rememberAircraftReports(memory, [], now + LAST_SEEN_LIMIT_MS + 1), { fresh: [], lastSeen: [], groundReports: [] });
});
test('an older provider report cannot replace a newer fix or revive a stale aircraft', () => {
  const fresh = classifyLiveAircraft({ ...raw, hex: 'retained-order' }, facility, now, 'new', now)!;
  const memory = new Map<string, AircraftTarget>();
  rememberAircraftReports(memory, [fresh], now);
  const old = { ...fresh, observedAt: now - 100_000, lat: 1, reportedLat: 1 };
  const result = rememberAircraftReports(memory, [old], now + 50_000);
  assert.equal(result.fresh.length, 0); assert.equal(result.lastSeen[0].lat, 60);
  assert.equal(result.lastSeen[0].observedAt, now);
  assert.equal(rememberAircraftReports(new Map(), [{ ...fresh, observedAt: now + 1 }], now).fresh.length, 0);
});
test('an initially older helicopter report is retained separately and never adds a synthetic track point', () => {
  assert.equal(classifyLiveAircraft({ ...raw, hex: 'old-initial', seen_pos: 90 }, facility, now, 'test', now), null);
  const report = classifyLiveAircraft({ ...raw, hex: 'old-initial', seen_pos: 90 }, facility, now, 'test', now, { retainOlderReport: true })!;
  assert.equal(report.observedAt, now - 90_000); assert.equal(report.trail.length, 0);
  const result = rememberAircraftReports(new Map(), [report], now);
  assert.equal(result.fresh.length, 0); assert.equal(result.lastSeen.length, 1);
});
