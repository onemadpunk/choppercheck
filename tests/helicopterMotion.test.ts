import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyLiveAircraft, advanceAircraftPositionsSmoothly } from '../src/services/radarService';
import { helicopterMotion } from '../src/utils/helicopterMotion';
import { rememberAircraftReports } from '../src/utils/aircraftMemory';
import { calculateDistanceNm } from '../src/data/aircraftDecoder';
import { INSTALLATIONS_AND_AIRPORTS } from '../src/data/installationsAndAirports';
import type { AircraftTarget } from '../src/types/radar';
const time = Date.parse('2026-12-05T12:00:00Z'), facility = INSTALLATIONS_AND_AIRPORTS[0];
function report(extra = {}) { return classifyLiveAircraft({hex:'407abc',flight:'HKS900',t:'S92',lat:59.8,lon:-3.2,alt_baro:2000,
  gs:130,track:90,seen_pos:0,...extra}, facility, time, 'test', time)!; }
test('display estimate uses original coordinates and elapsed time, without changing observations, history or live expiry', () => {
  const original = report(), before = structuredClone(original);
  const advanced = advanceAircraftPositionsSmoothly([original], 0, facility, time + 8000)[0];
  const a = helicopterMotion(advanced, [], time + 80_000)!, b = helicopterMotion(original, [], time + 80_000)!;
  assert.deepEqual(a,b); assert.deepEqual(original,before);
  assert.ok(Math.abs(calculateDistanceNm(a.from.lat,a.from.lon,a.lat,a.lon) - 130 * 80 / 3600) <= 0.051);
  const stored = rememberAircraftReports(new Map(), [original], time + 80_000);
  assert.equal(stored.fresh.length,0); assert.equal(stored.lastSeen.length,1);
  assert.equal(stored.lastSeen[0].observedAt,time); assert.equal(stored.lastSeen[0].lon,-3.2);
  assert.ok(helicopterMotion(stored.lastSeen[0],[],time+80_000));
});
test('movement starts after short smoothing and stops at two minutes, fading as report age increases', () => {
  const f=report();
  assert.equal(helicopterMotion(f,[],time+10_000),null);
  assert.ok(helicopterMotion(f,[],time+10_001));
  assert.ok(helicopterMotion(f,[],time+120_000));
  assert.equal(helicopterMotion(f,[],time+120_001),null);
  assert.equal(helicopterMotion(f,[],time-1),null);
  assert.ok(helicopterMotion(f,[],time+100_000)!.opacity < helicopterMotion(f,[],time+20_000)!.opacity);
});
test('unknown telemetry, ground reports, fixed wing, low/slow flight and turn indications cannot create longer movement', () => {
  const f=report();
  const blocked: Partial<AircraftTarget>[] = [{onGround:true},{isRotary:false},{speedReported:false},{trackReported:false},
    {altitudeReported:false},{altitudeFt:499},{groundSpeedKts:39},{groundSpeedKts:191},{trackDeg:NaN},
    {rollDeg:11},{verticalRateReported:true,verticalRateFpm:-701},{observedAt:undefined},
    {turnback:{status:'returning',baseCode:'TEST',baseName:'Test',maxDistanceNm:30,turnedAt:time,detectedAt:time}}];
  for (const change of blocked) assert.equal(helicopterMotion({...f,...change},[],time+60_000),null,JSON.stringify(change));
});
test('known landing-site guards apply at both ends and across the estimated path', () => {
  const f=report({gs:190,track:0}), site={...facility,lat:f.lat+3.15/60,lon:f.lon,isMobileUnit:false};
  assert.equal(helicopterMotion(f,[{...site,lat:f.lat}],time+60_000),null);
  assert.equal(helicopterMotion(f,[site],time+120_000),null,'a projected path must not pass through a landing site');
  assert.ok(helicopterMotion(f,[{...site,lon:f.lon+1}],time+60_000));
});
test('recent track bends block an estimate; late ground and fresher fixes replace it normally', () => {
  const f=report(); f.trail=[{lat:59.8,lon:-3.3,altFt:2000,timestamp:time-20_000},
    {lat:59.8,lon:-3.2,altFt:2000,timestamp:time-10_000},{lat:59.9,lon:-3.2,altFt:2000,timestamp:time}];
  assert.equal(helicopterMotion(f,[],time+60_000),null);
  const memory = new Map(); const initial=report(); rememberAircraftReports(memory,[initial],time);
  const grounded={...initial,onGround:true,observedAt:time+50_000};
  const current=rememberAircraftReports(memory,[grounded],time+60_000);
  assert.equal(current.lastSeen.length,0); assert.equal(current.fresh.length,0);
  assert.equal(helicopterMotion(current.groundReports[0],[],time+60_000),null);
});

test('a selected route estimate must belong to this observation and remain within its movement bound', () => {
  const f=report(), motion=helicopterMotion(f,[],time+90_000)!;
  const route={from:motion.from,destination:facility,reportAgeSeconds:90,basis:'published route' as const,
    estimated:{lat:motion.lat,lon:motion.lon}};
  assert.equal(helicopterMotion(f,[],time+90_000,route)?.basis,'published route');
  assert.equal(helicopterMotion(f,[],time+90_000,{...route,from:{lat:50,lon:0}}),null);
  assert.equal(helicopterMotion(f,[],time+90_000,{...route,estimated:{lat:motion.lat,lon:motion.lon+1}}),null);
  assert.equal(helicopterMotion(f,[],time+90_000,{...route,reportAgeSeconds:20}),null);
});
