import test from 'node:test';
import assert from 'node:assert/strict';
import type { JourneyLeg } from '../src/types/journey';
import type { OperatorSchedule, ScheduledFlight } from '../src/types/schedules';
import { classifyLiveAircraft } from '../src/services/radarService';
import { INSTALLATIONS_AND_AIRPORTS } from '../src/data/installationsAndAirports';
import { currentJourneyRow, insertJourneyLeg, journeyPositionMatch, makePublishedLeg, moveJourneyLeg, readJourney, readableJourneyRoute, validJourneyDate, validJourneyLeg } from '../src/utils/journey';
const now=Date.parse('2026-12-05T12:00:00Z');
const row:ScheduledFlight={id:'out-64',flightNumber:'64B',route:'EGPB / GL',scheduledDeparture:'11:00',actualDeparture:null,estimatedArrival:'12:30',actualArrival:null,status:'On Time',notes:null};
const board:OperatorSchedule={operator:'Bristow',base:'EGPB',date:'2026-12-05',fetchedAt:now,sourceUrl:'https://www.bristowgroup.com/flight-status',sourceUpdatedLabel:null,flights:[row]};
const leg=makePublishedLeg(board,row);
const report=(more={})=>classifyLiveAircraft({hex:'407abc',flight:'BHL64B',r:'G-TEST',t:'S92',lat:60,lon:-1,alt_baro:2000,gs:130,track:90,seen_pos:1,...more},INSTALLATIONS_AND_AIRPORTS[0],now,'test',now)!;
const manual:JourneyLeg={id:'manual-one',date:'2026-12-05',transport:'fixed_wing',flightNumber:'LOG900',from:'Aberdeen',to:'Sumburgh'};
test('published selection preserves source evidence and does not infer an aircraft type, direction or actual times',()=>{
  assert.equal(leg.transport,'unknown');assert.equal(leg.published?.row.actualDeparture,null);
  assert.equal(leg.published?.sourceUrl,board.sourceUrl);assert.equal(leg.from,'');assert.equal(leg.to,'');
  assert.equal(validJourneyLeg(leg),true);
  assert.match(readableJourneyRoute('EGPB / GL',INSTALLATIONS_AND_AIRPORTS),/Sumburgh.*Glen Lyon/);
  assert.equal(readableJourneyRoute('EGPB / UNLISTED',INSTALLATIONS_AND_AIRPORTS),'EGPB / UNLISTED');
  const copy=makePublishedLeg(board,row);copy.published!.row.status='Changed';assert.equal(row.status,'On Time');
});
test('saved plan validation rejects invalid dates and untrusted source URLs, deduplicates and bounds storage',()=>{
  assert.equal(validJourneyDate('2026-02-30'),false);assert.equal(validJourneyDate('2026-12-05'),true);
  const forged={...leg,published:{...leg.published!,sourceUrl:'javascript:alert(1)'}};
  const parsed=readJourney(JSON.stringify({version:1,legs:[manual,leg,leg,forged,{...manual,id:'invalid',date:'bad'}]}));
  assert.deepEqual(parsed,[manual,leg]);
  assert.equal(readJourney('{broken').length,0);assert.equal(readJourney(' '.repeat(50001)).length,0);
  assert.equal(readJourney(JSON.stringify({version:1,legs:Array.from({length:20},(_,i)=>({...manual,id:String(i)}))})).length,6);
  assert.equal(validJourneyLeg({...manual,transport:'unknown'}),false);
});
test('manual connection and published leg retain user order without inferring a through journey',()=>{
  const plan=insertJourneyLeg([leg],manual);assert.deepEqual(plan,[leg,manual]);
  assert.deepEqual(moveJourneyLeg(plan,manual.id,-1),[manual,leg]);
  assert.equal(insertJourneyLeg(plan,leg),plan);assert.equal(moveJourneyLeg(plan,leg.id,-1),plan);
  assert.equal(insertJourneyLeg(Array.from({length:6},(_,i)=>({...manual,id:String(i)})),leg).length,6);
});
test('board refresh requires the same source/date and treats missing, ambiguous and changed routes separately',()=>{
  assert.equal(currentJourneyRow(leg,board,now).row,row);
  assert.equal(currentJourneyRow(leg,{...board,fetchedAt:now-301000},now).row,undefined);
  assert.equal(currentJourneyRow(leg,{...board,date:'2026-12-04'},now).row,undefined);
  assert.match(currentJourneyRow(leg,{...board,flights:[{...row,route:'EGPB / UNLISTED'}]},now).reason!,/route changed/);
  assert.match(currentJourneyRow(leg,{...board,flights:[{...row,id:'a',route:'EGPB / A'},{...row,id:'b',route:'EGPB / B'}]},now).reason!,/More than one/);
});
test('current callsign association is scoped for shortened operator numbers and never selected by location',()=>{
  const f=report(),before=structuredClone(f);
  assert.deepEqual(journeyPositionMatch(leg,[f],board,now),[f]);assert.deepEqual(f,before);
  assert.equal(journeyPositionMatch(leg,[{...f,helicopterOperator:'CHC'}],board,now).length,0);
  assert.equal(journeyPositionMatch(leg,[report({flight:'HKS64B'})],board,now).length,0);
  assert.equal(journeyPositionMatch(leg,[report({flight:'BHL64C'})],board,now).length,0);
  assert.equal(journeyPositionMatch(leg,[f],{...board,fetchedAt:now-301000},now).length,0);
});
test('cancelled, completed, changed-route, past and future entries cannot associate with a current report',()=>{
  for(const status of ['Cancelled','Landed at 12:00','Arrived','Complete'])assert.equal(journeyPositionMatch(leg,[report()],{...board,flights:[{...row,status}]},now).length,0);
  assert.equal(journeyPositionMatch({...leg,date:'2026-12-06'},[report()],board,now).length,0);
  assert.equal(journeyPositionMatch({...leg,date:'2026-12-04'},[report()],board,now).length,0);
  assert.equal(journeyPositionMatch(leg,[report()],{...board,flights:[{...row,route:'EGPD / GL'}]},now).length,0);
});
test('fixed-wing connections and full published callsigns can match without classifying all board flights as helicopters',()=>{
  const fixed=report({hex:'407bbb',flight:'LOG900',t:'DHC6'});
  assert.equal(journeyPositionMatch(manual,[fixed],undefined,now).length,1);
  assert.equal(journeyPositionMatch({...manual,transport:'helicopter'},[fixed],undefined,now).length,0);
  const full={...row,flightNumber:'LOG900'},published=makePublishedLeg(board,full);
  assert.equal(journeyPositionMatch(published,[fixed],{...board,flights:[full]},now).length,1);
});
test('newer ground state wins before matching; duplicate callsigns stay ambiguous and old/future/fallback identifiers do not match',()=>{
  const f=report(),ground={...f,onGround:true,observedAt:now};
  assert.deepEqual(journeyPositionMatch(leg,[f,ground],board,now),[ground]);
  assert.equal(journeyPositionMatch(leg,[f,{...f,hex:'407ddd'}],board,now).length,2);
  assert.equal(journeyPositionMatch(leg,[{...f,observedAt:now-601000}],board,now).length,0);
  assert.equal(journeyPositionMatch(leg,[{...f,observedAt:now+1}],board,now).length,0);
  assert.equal(journeyPositionMatch({...manual,flightNumber:'G-TEST'},[{...f,callsign:'G-TEST'}],undefined,now).length,0);
  const midnight=Date.parse('2026-12-06T00:02:00Z');
  assert.equal(journeyPositionMatch({...manual,date:'2026-12-06',transport:'helicopter',flightNumber:'BHL64B'},[{...f,observedAt:midnight-180000}],undefined,midnight).length,0);
});
