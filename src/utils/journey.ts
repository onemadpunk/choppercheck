import type { AircraftTarget } from '../types/radar';
import type { JourneyLeg } from '../types/journey';
import { SCHEDULE_BOARDS, ukScheduleDate, type OperatorSchedule, type ScheduledFlight } from '../types/schedules';
import { isRotaryAircraft } from './dataQuality';
import { resolveBoardStop } from './flightBoardMatch';
import type { InstallationOrAirport } from '../types/radar';

export const JOURNEY_KEY = 'choppercheck_journey_v1';
export const MAX_JOURNEY_LEGS = 6;
const text = (value: unknown, max: number) => typeof value === 'string' && value.length <= max && !/[\x00-\x1f]/.test(value);
export const flightIdentifier = (value: string) => value.toUpperCase().replace(/[\s-]/g, '');
export function validJourneyDate(value: unknown): value is string {
  return typeof value === 'string' && /^20\d\d-\d\d-\d\d$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
}
export function publishedLegId(board: Pick<OperatorSchedule,'operator'|'base'|'date'>, row: ScheduledFlight) {
  return `published:${board.operator}:${board.base}:${board.date}:${row.id}`;
}
export function makePublishedLeg(board: OperatorSchedule, row: ScheduledFlight): JourneyLeg {
  return { id: publishedLegId(board,row), date: board.date, transport:'unknown', flightNumber:row.flightNumber,
    from:'', to:'', published:{operator:board.operator,base:board.base,date:board.date,fetchedAt:board.fetchedAt,
      sourceUrl:board.sourceUrl,sourceUpdatedLabel:board.sourceUpdatedLabel,row:structuredClone(row)} };
}
function validRow(row: any): row is ScheduledFlight {
  return row && text(row.id,180) && text(row.flightNumber,32) &&
    ['route','status','notes','scheduledDeparture','actualDeparture','estimatedArrival','actualArrival'].every(key =>
      row[key] === null || text(row[key], key === 'notes' ? 1000 : 300)) &&
    ['scheduledArrival','estimatedDeparture'].every(key => row[key] === undefined || row[key] === null || text(row[key],300)) &&
    (row.direction === undefined || row.direction === 'arrival' || row.direction === 'departure');
}
export function validJourneyLeg(leg: any): leg is JourneyLeg {
  if (!leg || !text(leg.id,300) || !leg.id || !validJourneyDate(leg.date) ||
    !['helicopter','fixed_wing','other','unknown'].includes(leg.transport) || !text(leg.flightNumber,32) || !text(leg.from,100) || !text(leg.to,100)) return false;
  if (!leg.published) return leg.transport!=='unknown' && Boolean(leg.flightNumber.trim() || leg.from.trim() && leg.to.trim());
  const source = leg.published;
  return leg.transport === 'unknown' && source.date === leg.date && Number.isFinite(source.fetchedAt) &&
    (source.sourceUpdatedLabel===null || text(source.sourceUpdatedLabel,300)) &&
    SCHEDULE_BOARDS.some(board => board.operator === source.operator && board.url === source.sourceUrl &&
      (board.bases as readonly string[]).includes(source.base)) && validRow(source.row) &&
    leg.flightNumber === source.row.flightNumber && leg.id === publishedLegId(source,source.row);
}
export function readJourney(saved: string | null): JourneyLeg[] {
  if (!saved || saved.length > 50_000) return [];
  try {
    const data=JSON.parse(saved);
    if (data?.version !== 1 || !Array.isArray(data.legs)) return [];
    const seen=new Set<string>();
    return data.legs.filter((leg: unknown): leg is JourneyLeg => validJourneyLeg(leg) && !seen.has(leg.id) && !!seen.add(leg.id)).slice(0,MAX_JOURNEY_LEGS);
  } catch { return []; }
}
export function insertJourneyLeg(legs: JourneyLeg[], leg: JourneyLeg) {
  if (!validJourneyLeg(leg) || legs.some(row=>row.id===leg.id) || legs.length>=MAX_JOURNEY_LEGS) return legs;
  return [...legs,leg];
}
export function moveJourneyLeg(legs: JourneyLeg[], id: string, delta: number) {
  const index=legs.findIndex(leg=>leg.id===id), next=index+delta;
  if (![-1,1].includes(delta) || index<0 || next<0 || next>=legs.length) return legs;
  const copy=[...legs]; [copy[index],copy[next]]=[copy[next],copy[index]]; return copy;
}
export function boardKey(source: Pick<OperatorSchedule,'operator'|'base'|'date'>) { return [source.operator,source.base,source.date].join(':'); }
export function readableJourneyRoute(route:string|null,facilities:InstallationOrAirport[]):string {
  if(!route)return 'Route not published';
  const whole=resolveBoardStop(route,facilities);if(whole)return whole.shortName;
  const stops=route.split(/\s*(?:→|->|\/|\s–\s|\s-\s|-)\s*/).map(stop=>resolveBoardStop(stop,facilities));
  return stops.length>1&&stops.every(Boolean)?stops.map(stop=>stop!.shortName).join(' → '):route;
}
export function currentJourneyRow(leg: JourneyLeg, board?: OperatorSchedule, now=Date.now()): { row?: ScheduledFlight; reason?: string } {
  const selected=leg.published;
  if (!selected) return {};
  if (!board || boardKey(board)!==boardKey(selected) || board.sourceUrl!==selected.sourceUrl ||
    !Number.isFinite(board.fetchedAt) || board.fetchedAt>now+30_000 || now-board.fetchedAt>5*60_000)
    return {reason:'Current board unavailable'};
  const candidates=board.flights.filter(row=>flightIdentifier(row.flightNumber)===flightIdentifier(leg.flightNumber) && row.direction===selected.row.direction);
  const exact=candidates.filter(row=>row.id===selected.row.id);
  const sameRoute=candidates.filter(row=>(row.route??'').trim()===(selected.row.route??'').trim());
  const found=exact.length===1 ? exact[0] : sameRoute.length===1 ? sameRoute[0] : undefined;
  if (!found) return {reason:candidates.length>1?'More than one published entry matches':'Saved flight not found on the current board'};
  if ((found.route??'').trim()!==(selected.row.route??'').trim()) return {row:found,reason:'Published route changed; check the operator'};
  return {row:found};
}
/** Identifies a report with the same identifier, never a confirmed flown leg or passenger flight. */
export function journeyPositionMatch(leg: JourneyLeg, reports: AircraftTarget[], board?: OperatorSchedule, now=Date.now()) {
  if (leg.date!==ukScheduleDate(now) || !leg.flightNumber.trim()) return [];
  const current=currentJourneyRow(leg,board,now);
  if (leg.published && (!current.row || current.reason || current.row.actualArrival || /cancel|arrived|landed|complete/i.test(current.row.status??''))) return [];
  const id=flightIdentifier(leg.flightNumber), unique=new Map<string,AircraftTarget>();
  for (const report of reports) {
    if (!Number.isFinite(report.observedAt) || report.observedAt!>now || now-report.observedAt!>600_000) continue;
    const prior=unique.get(report.hex);
    if (!prior || report.observedAt!>prior.observedAt! || report.observedAt===prior.observedAt && report.onGround) unique.set(report.hex,report);
  }
  const matches:AircraftTarget[]=[];
  for (const report of unique.values()) {
    if (flightIdentifier(report.callsign)===flightIdentifier(report.hex) || flightIdentifier(report.callsign)===flightIdentifier(report.registration)) continue;
    if (leg.transport==='helicopter' && !isRotaryAircraft(report) || leg.transport==='fixed_wing' && isRotaryAircraft(report)) continue;
    let identified=flightIdentifier(report.callsign)===id;
    if (!identified && leg.published && leg.published.operator!=='Sumburgh Airport') {
      if (report.helicopterOperator!==leg.published.operator) continue;
      const prefix={Bristow:'BHL',OHS:'ULR',NHV:'NHZ',CHC:undefined}[leg.published.operator];
      identified=Boolean(prefix && /^\d[A-Z0-9]*$/.test(id) && flightIdentifier(report.callsign)===prefix+id);
    }
    if (identified && ukScheduleDate(report.observedAt!)===leg.date) matches.push(report);
  }
  return matches;
}
