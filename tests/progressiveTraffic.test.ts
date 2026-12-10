import test from 'node:test';
import assert from 'node:assert/strict';
import {fetchRegionSnapshot,fetchHybridRadarTraffic,resetDirectCooldown,type RadarTrafficResult} from '../src/services/radarService.ts';
import {INSTALLATIONS_AND_AIRPORTS} from '../src/data/installationsAndAirports.ts';

test('a fast source publishes before a slow source, then both remain pooled without extra requests', async()=>{
 resetDirectCooldown();const now=Date.now(),requests:string[]=[],updates:any[]=[];
 let release!:()=>void;const delayed=new Promise<void>(resolve=>release=resolve);
 const pending=fetchRegionSnapshot('north-sea',new AbortController().signal,(async input=>{
  const url=String(input);requests.push(url);
  if(url.includes('airplanes.live'))return Response.json({now,ac:[{hex:'407aaa'}]});
  await delayed;return Response.json({now,source:'slow-relay',ac:[{hex:'407bbb'}]});
 }) as typeof fetch,now,snapshot=>updates.push(snapshot));
 try{
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(updates.length,1);assert.equal(updates[0].partial,true);
  assert.deepEqual(updates[0].feeds.flatMap((feed:any)=>feed.ac.map((ac:any)=>ac.hex)),['407aaa']);
 }finally{release();}
 const final=await pending;
 assert.deepEqual(final.feeds.flatMap((feed:any)=>feed.ac.map((ac:any)=>ac.hex)),['407aaa','407bbb']);
 assert.equal(requests.length,2);assert.equal(updates.length,2);
});

test('the first regional source reaches the UI callback while the relay is still pending, retaining observation time',async()=>{
 resetDirectCooldown();const saved=globalThis.fetch,now=Date.now(),updates:RadarTrafficResult[]=[];
 let release!:()=>void;const delayed=new Promise<void>(resolve=>release=resolve);
 globalThis.fetch=(async input=>{
  if(String(input).includes('airplanes.live'))return Response.json({now,ac:[{hex:'407abc',flight:'HKS777',t:'S92',lat:60.2,lon:-3.8,seen_pos:2,alt_baro:2000}]});
  await delayed;return Response.json({now,source:'relay',ac:[{hex:'478abc',flight:'BHL777',t:'S92',lat:60.3,lon:-3.9,seen_pos:1,alt_baro:2000}]});
 }) as typeof fetch;
 const facility=INSTALLATIONS_AND_AIRPORTS.find(site=>site.id==='wos-glen-lyon-fpso')!;
 const pending=fetchHybridRadarTraffic(60.2,-3.8,facility,0,false,undefined,undefined,value=>updates.push(value));
 try{
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(updates.length>0);assert.equal(updates[0].flights[0].callsign,'HKS777');
  assert.equal(updates[0].flights[0].observedAt,now-2000);assert.equal(updates[0].partial,true);
 }finally{release();}
 try{const result=await pending;assert.equal(result.flights.length,2);assert.deepEqual(new Set(result.flights.map(f=>f.callsign)),new Set(['HKS777','BHL777']));}
 finally{globalThis.fetch=saved;}
});

test('aborted collections cannot publish late source data',async()=>{
 resetDirectCooldown();const controller=new AbortController(),updates:any[]=[];let release!:()=>void;
 const delayed=new Promise<void>(resolve=>release=resolve);
 const pending=fetchRegionSnapshot('north-sea',controller.signal,(async()=>{await delayed;return Response.json({now:Date.now(),ac:[]});}) as typeof fetch,Date.now(),value=>updates.push(value));
 controller.abort();release();await pending;
 assert.equal(updates.length,0);
});
