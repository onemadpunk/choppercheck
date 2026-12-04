import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fetchAircraftDossier, resetAircraftDossiers } from '../src/services/aircraftDossier';
import { applyAircraftReference, resetAircraftDirectory } from '../src/services/aircraftDirectory';
import type { AircraftTarget } from '../src/types/radar';

const originalFetch=globalThis.fetch;
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status});
const none=()=>json({},404);
beforeEach(()=>{resetAircraftDossiers();resetAircraftDirectory();});
afterEach(()=>{globalThis.fetch=originalFetch;});

test('a registration learned from metadata triggers the photo fallback after the empty hex lookup', async () => {
  const calls:string[]=[];
  globalThis.fetch=(async(input:unknown)=>{
    const url=String(input);calls.push(url);
    if(url.startsWith('/aircraft-directory/'))return none();
    if(url.includes('/photos/hex/'))return json({photos:[]});
    if(url.includes('/v0/aircraft/')) {
      await new Promise(resolve=>setTimeout(resolve,5));
      return json({response:{aircraft:{mode_s:'ABC001',registration:'D-TEST',icao_type:'EC45',type:'H145',manufacturer:'Airbus',registered_owner:'Example leasing company'}}});
    }
    if(url.endsWith('/photos/reg/D-TEST'))return json({photos:[{thumbnail_large:{src:'https://example.test/photo.jpg'},link:'https://example.test/photo/1',photographer:'Test Photographer'}]});
    return none();
  }) as typeof fetch;
  const out=await fetchAircraftDossier('ABC001','TEST001','Unknown',new AbortController().signal);
  assert.equal(out.registration,'D-TEST');assert.equal(out.typeCode,'EC45');
  assert.equal(out.photoStatus,'available');assert.equal(out.photographer,'Test Photographer');
  assert.equal(out.photoSource,'Planespotters.net');assert.equal(out.registeredOwner,'Example leasing company');
  assert.equal(out.operator,undefined,'A registered owner is not necessarily the operator');
  assert.ok(calls.indexOf('https://api.planespotters.net/pub/photos/reg/D-TEST')>calls.findIndex(x=>x.includes('/v0/aircraft/')));
  const count=calls.length;
  await fetchAircraftDossier('ABC001','TEST001','Unknown',new AbortController().signal);
  assert.equal(calls.length,count);
});

test('G-XSAS keeps its checked identity when the APIs know nothing, with explicit photo unavailability', async () => {
  let calls=0;
  globalThis.fetch=(async(input:unknown)=>{calls++;return String(input).includes('/photos/hex/')?json({photos:[]}):String(input).includes('/photos/reg/')?json({},403):none();}) as typeof fetch;
  const out=await fetchAircraftDossier('4082A1','GXSAS','Unknown',new AbortController().signal);
  assert.equal(out.registration,'G-XSAS');assert.equal(out.typeCode,'EC45');assert.equal(out.operator,'Gama Aviation');
  assert.equal(out.photoStatus,'unavailable');assert.equal(out.photoUrl,undefined);
  assert.equal(out.origin,undefined);assert.equal(out.destination,undefined);
  const count=calls;
  await fetchAircraftDossier('4082A1','GXSAS','Unknown',new AbortController().signal);
  assert.equal(calls,count,'A refused photo lookup backs off rather than retrying on every reopen');
});

test('a conflicting metadata identity cannot supply another aircraft registration or photo', async () => {
  const calls:string[]=[];
  globalThis.fetch=(async(input:unknown)=>{
    const url=String(input);calls.push(url);
    if(url.includes('/v0/aircraft/'))return json({response:{aircraft:{mode_s:'ABC001',registration:'G-WRONG',icao_type:'B738',url_photo:'https://example.test/wrong.jpg'}}});
    return url.includes('/photos/hex/')?json({photos:[]}):none();
  }) as typeof fetch;
  const out=await fetchAircraftDossier('ABC001','TEST001','D-TEST',new AbortController().signal);
  assert.equal(out.registration,undefined);assert.equal(out.photoUrl,undefined);
  assert.ok(!calls.some(url=>url.endsWith('/reg/G-WRONG')));
});

test('an aborted lookup never caches an empty answer, and a later lookup can find the photo', async () => {
  let aborted=true;
  globalThis.fetch=(async(input:unknown)=>{
    if(aborted)throw new DOMException('aborted','AbortError');
    return String(input).includes('/photos/hex/')?json({photos:[{thumbnail:{src:'https://example.test/found.jpg'},link:'https://example.test/photo/2',photographer:'Another Photographer'}]}):none();
  }) as typeof fetch;
  const controller=new AbortController();controller.abort();
  await fetchAircraftDossier('ABC001','TEST001','Unknown',controller.signal);
  aborted=false;resetAircraftDirectory();
  const out=await fetchAircraftDossier('ABC001','TEST001','Unknown',new AbortController().signal);
  assert.equal(out.photoStatus,'available');
});

test('backup photos retain their actual provider instead of being credited to Planespotters', async () => {
  globalThis.fetch=(async(input:unknown)=>String(input).includes('/v0/aircraft/')?json({response:{aircraft:{mode_s:'ABC001',registration:'D-TEST',icao_type:'EC45',url_photo_thumbnail:'https://example.test/backup.jpg'}}}):none()) as typeof fetch;
  const out=await fetchAircraftDossier('ABC001','TEST001','Unknown',new AbortController().signal);
  assert.equal(out.photoSource,'Airport-Data via ADSBDB');assert.equal(out.photoUrl,'https://example.test/backup.jpg');
});

test('metadata can complete a partial directory record without attributing its new registration to Mictronics', async () => {
  const revision='b'.repeat(40);
  globalThis.fetch=(async(input:unknown)=>{
    const url=String(input);
    if(url.endsWith('/manifest.json'))return json({schemaVersion:1,source:{revision,updatedAt:'2026-11-29T00:00:00Z'},shards:['ABC']});
    if(url.endsWith('/ABC.json'))return json({'001':['','EC45','Airbus H145']});
    if(url.includes('/v0/aircraft/'))return json({response:{aircraft:{mode_s:'ABC001',registration:'D-TEST',icao_type:'EC45',type:'H145'}}});
    return none();
  }) as typeof fetch;
  const out=await fetchAircraftDossier('ABC001','TEST001','Unknown',new AbortController().signal);
  assert.equal(out.reference?.sourceName,'Mictronics aircraft database');assert.equal(out.reference?.registration,undefined);
  assert.equal(out.metadataReference?.registration,'D-TEST');assert.equal(out.metadataReference?.sourceName,'ADSBDB aircraft reference');
  const raw={hex:'ABC001',registration:'Unknown',typeCode:'ACFT',operator:'Operator not reported',category:'offshore_heli'} as AircraftTarget;
  const partial=applyAircraftReference(raw,out.reference);
  const complete=applyAircraftReference(partial,out.metadataReference);
  assert.equal(partial.typeCode,'EC45');assert.equal(partial.identityReference?.sourceName,'Mictronics aircraft database');
  assert.equal(complete.registration,'D-TEST');assert.equal(complete.identityReference?.sourceName,'ADSBDB aircraft reference');
});
