import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { applyAircraftReference, getAircraftReference, loadAircraftReference, resetAircraftDirectory } from '../src/services/aircraftDirectory';
import { classifyLiveAircraft } from '../src/services/radarService';
import type { AircraftTarget, InstallationOrAirport } from '../src/types/radar';

beforeEach(resetAircraftDirectory);
const now = Date.parse('2026-12-04T21:00:00Z');
const flight = (hex='4082A1') => ({ hex, callsign:'GXSAS', registration:'Unknown',typeCode:'ACFT',typeFullName:'Helicopter (model unavailable)',
  operator:'Operator not reported',isRotary:true,category:'offshore_heli',observedAt:now-12_000,
  lat:58,lon:-3,altitudeFt:2000,originCode:'Unknown',destinationCode:'Unknown',provider:'airplanes.live',trail:[{lat:58,lon:-3,timestamp:now-12_000,altFt:2000}],
} as AircraftTarget);

test('checked G-XSAS identity fills gaps without changing telemetry, timestamps, route or provider', () => {
  const raw = flight();
  const out = applyAircraftReference(raw, getAircraftReference(raw.hex,now));
  assert.equal(out.registration,'G-XSAS'); assert.equal(out.typeCode,'EC45'); assert.equal(out.operator,'Gama Aviation');
  assert.equal(out.typeFullName,'Airbus Helicopters H145');
  assert.deepEqual(out.identityReference?.fields,['registration','type','operator']);
  for (const key of ['observedAt','lat','lon','altitudeFt','originCode','destinationCode','provider','trail'] as const) assert.deepEqual(out[key],raw[key]);
  assert.equal(raw.registration,'Unknown');
  assert.equal(getAircraftReference(raw.hex,Date.parse('2027-06-05')),undefined);
  assert.equal(getAircraftReference(raw.hex,Date.parse('2026-12-01')),undefined);
});

test('a contradictory feed registration or type prevents stale reference information being attached', () => {
  const reference = getAircraftReference('4082A1',now)!;
  const differentReg = {...flight(),registration:'G-OTHER'};
  const differentType = {...flight(),typeCode:'BE20',isRotary:false};
  assert.equal(applyAircraftReference(differentReg,reference),differentReg);
  assert.equal(applyAircraftReference(differentType,reference),differentType);
  const raw = flight();
  assert.equal(applyAircraftReference(raw,{...reference,validUntil:'2000-01-01T00:00:00Z'}),raw);
  assert.equal(applyAircraftReference({...flight(),operator:'New reported operator'},reference).operator,'New reported operator');
});

test('100 same-shard lookups share a manifest and shard request; later reads stay local', async () => {
  const calls:string[]=[];
  const revision='a'.repeat(40);
  const fetcher=(async (url:unknown) => {
    calls.push(String(url)); await new Promise(resolve=>setTimeout(resolve,2));
    return new Response(JSON.stringify(String(url).endsWith('manifest.json') ?
      {schemaVersion:1,source:{revision,updatedAt:'2026-11-29T00:00:00Z'},shards:['ABC']} :
      {'001':['D-TEST','EC45','AIRBUS HELICOPTERS EC-145']}),{status:200});
  }) as typeof fetch;
  const results=await Promise.all(Array.from({length:100},()=>loadAircraftReference('abc001',fetcher)));
  assert.equal(calls.length,2);
  assert.ok(calls.every(url=>url.startsWith('/aircraft-directory/')));
  assert.ok(results.every(r=>r?.registration==='D-TEST' && r.typeCode==='EC45'));
  assert.equal((await loadAircraftReference('ABC001',fetcher))?.sourceName,'Mictronics aircraft database');
  assert.equal(calls.length,2);
});

test('missing or malformed directory data leaves positions and missing fields untouched', async () => {
  const fetcher=(async()=>new Response('<html>not a manifest</html>',{status:200})) as typeof fetch;
  assert.equal(await loadAircraftReference('ABC001',fetcher),undefined);
  const raw=flight('ABC001'); assert.equal(applyAircraftReference(raw),raw);
  assert.equal(await loadAircraftReference('../etc',fetcher),undefined);
});

test('category A7 gives an honest helicopter label without inventing a model or operator', () => {
  const target=classifyLiveAircraft({hex:'ABC001',category:'A7',lat:58,lon:-3,seen_pos:1,alt_baro:2000},
    {lat:60,lon:-4} as InstallationOrAirport,now,'test',now)!;
  assert.equal(target.typeCode,'ACFT'); assert.equal(target.typeFullName,'Helicopter (model unavailable)');
  assert.equal(target.registration,'Unknown'); assert.equal(target.operator,'Operator not reported');
  assert.equal(target.isRotary,true);
});
