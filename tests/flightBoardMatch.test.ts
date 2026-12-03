import test from 'node:test';
import assert from 'node:assert/strict';
import { INSTALLATIONS_AND_AIRPORTS } from '../src/data/installationsAndAirports';
import { calculateBearingDeg, calculateDistanceNm } from '../src/data/aircraftDecoder';
import { classifyLiveAircraft } from '../src/services/radarService';
import { rememberAircraftReports } from '../src/utils/aircraftMemory';
import { matchFlightBoards, publishedRouteGuide, resolveBoardStop } from '../src/utils/flightBoardMatch';
import type { OperatorSchedule, ScheduledFlight } from '../src/types/schedules';

const NOW = Date.parse('2026-12-03T12:00:00Z');
const facilities = INSTALLATIONS_AND_AIRPORTS;
const base = facilities.find(f => f.code === 'EGPB')!;
const gl = facilities.find(f => f.id === 'wos-glen-lyon-fpso')!;
const raw = { hex:'407abc',flight:'BHL64B',r:'G-TEST',t:'S92',lat:60.05,lon:-2.0,alt_baro:2000,gs:130,
  track:calculateBearingDeg(60.05,-2,gl.lat,gl.lon),seen_pos:0 };
const flight = classifyLiveAircraft(raw,base,NOW-90_000,'test',NOW,{retainOlderReport:true})!;
const row: ScheduledFlight = { id:'test-row',flightNumber:'64B',route:'EGPB / GL',scheduledDeparture:'11:30',actualDeparture:'11:32',estimatedArrival:null,actualArrival:null,status:'Departed',notes:null };
const board: OperatorSchedule = { operator:'Bristow',base:'EGPB',date:'2026-12-03',fetchedAt:NOW,
  sourceUrl:'https://www.bristowgroup.com/flight-status',sourceUpdatedLabel:null,flights:[row] };

test('matches exact callsign or operator-scoped number, preserving day, route and source evidence', () => {
  const match = matchFlightBoards(flight,[board],facilities,NOW)!;
  assert.equal(match.automaticDestination?.id,gl.id);
  assert.equal(match.rows[0].sourceUrl,board.sourceUrl);
  assert.equal(resolveBoardStop('Glen Lyon',facilities)?.id,gl.id);
  assert.equal(resolveBoardStop('LSI',facilities)?.id,base.id);
  assert.equal(matchFlightBoards({...flight,callsign:'BHL64C'},[board],facilities,NOW),null);
  assert.equal(matchFlightBoards(flight,[{...board,date:'2026-12-02'}],facilities,NOW),null);
  assert.equal(matchFlightBoards(flight,[{...board,fetchedAt:NOW-301_000}],facilities,NOW),null);
  assert.equal(matchFlightBoards(flight,[{...board,operator:'OHS',sourceUrl:'https://ultimate-aviation.net/flight-times/'}],facilities,NOW),null);
  assert.equal(matchFlightBoards({...flight,callsign:flight.hex},[board],facilities,NOW),null);
});

test('OHS number matching does not cross operators and can resolve a multi-stop published route without choosing a leg', () => {
  const ohsFlight = {...flight,callsign:'ULR82E',helicopterOperator:'OHS' as const};
  const ohs = {...board,operator:'OHS' as const,sourceUrl:'https://ultimate-aviation.net/flight-times/',flights:[{...row,flightNumber:'82E',route:'Sumburgh-Glen Lyon-Sumburgh'}]};
  const match = matchFlightBoards(ohsFlight,[ohs],facilities,NOW)!;
  assert.equal(match.rows.length,1);
  assert.equal(match.automaticDestination,undefined);
  assert.equal(publishedRouteGuide(ohsFlight,match,undefined,NOW),null);
  assert.ok(publishedRouteGuide(ohsFlight,match,gl.id,NOW)?.estimated);
  assert.equal(matchFlightBoards({...ohsFlight,helicopterOperator:'Bristow'},[ohs],facilities,NOW),null);
});

test('outbound/return ambiguity, cancellation and completed flights never silently select a destination', () => {
  const mixed = {...board,flights:[row,{...row,id:'return',route:'GL / EGPB'}]};
  const match = matchFlightBoards(flight,[mixed],facilities,NOW)!;
  assert.equal(match.automaticDestination,undefined);
  assert.equal(publishedRouteGuide(flight,match,undefined,NOW),null);
  for (const status of ['Cancelled','Arrived','Landed at 11:40']) {
    const cancelled = matchFlightBoards(flight,[{...board,flights:[{...row,status}]}],facilities,NOW)!;
    assert.equal(cancelled.allowProjection,false);
    assert.equal(publishedRouteGuide(flight,cancelled,gl.id,NOW),null);
  }
});

test('a separate two-minute gap estimate cannot change the real position, age, trail or live count', () => {
  const match = matchFlightBoards(flight,[board],facilities,NOW)!;
  const before = structuredClone(flight);
  const guide = publishedRouteGuide(flight,match,undefined,NOW)!;
  assert.ok(guide.estimated);
  assert.ok(calculateDistanceNm(guide.from.lat,guide.from.lon,guide.estimated!.lat,guide.estimated!.lon) <= 130*90/3600+0.01);
  assert.deepEqual(flight,before);
  const reports = rememberAircraftReports(new Map(),[flight],NOW);
  assert.equal(reports.fresh.length,0); assert.equal(reports.lastSeen.length,1);
  assert.equal(publishedRouteGuide({...flight,onGround:true},match,undefined,NOW),null);
  assert.equal(publishedRouteGuide({...flight,observedAt:NOW-121_000},match,undefined,NOW)?.estimated,undefined);
  assert.equal(publishedRouteGuide({...flight,trackDeg:(flight.trackDeg+180)%360},match,undefined,NOW)?.estimated,undefined);
  assert.equal(publishedRouteGuide({...flight,observedAt:NOW-10_000},match,undefined,NOW)?.estimated,undefined);
});

test('unknown stops, stale mobile destinations and near-destination reports do not invent arrival or a projected position', () => {
  const unknown = matchFlightBoards(flight,[{...board,flights:[{...row,route:'EGPB / UNLISTED'}]}],facilities,NOW)!;
  assert.equal(unknown.automaticDestination,undefined);
  assert.equal(publishedRouteGuide(flight,unknown,undefined,NOW),null);
  const match = matchFlightBoards(flight,[board],facilities,NOW)!;
  assert.equal(publishedRouteGuide({...flight,reportedLat:gl.lat,reportedLon:gl.lon},match,undefined,NOW)?.estimated,undefined);
  const moving = {...match,automaticDestination:{...gl,isMobileUnit:true,aisUpdatedAt:NOW-31*60_000}};
  assert.equal(publishedRouteGuide(flight,moving,undefined,NOW),null);
});
