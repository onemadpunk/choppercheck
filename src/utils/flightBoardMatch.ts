import type { AircraftTarget, InstallationOrAirport } from '../types/radar';
import { SCHEDULE_BOARDS, ukScheduleDate, type OperatorSchedule, type ScheduledFlight, type ScheduleSource } from '../types/schedules';
import { calculateBearingDeg, calculateDistanceNm } from '../data/aircraftDecoder';
import { resolveHeliAdminStopCode } from '../data/installationsAndAirports';

export interface MatchedBoardRow { operator: ScheduleSource; base: string; sourceUrl: string; checkedAt: number; row: ScheduledFlight }
export interface FlightBoardMatch {
  rows: MatchedBoardRow[]; routes: string[]; destinations: InstallationOrAirport[];
  automaticDestination?: InstallationOrAirport; allowProjection: boolean; explanation: string;
}
const flightId = (value: string) => value.toUpperCase().replace(/[\s-]/g, '');
const nameId = (value: string) => value.toUpperCase().replace(/\([^)]*\)/g, '').replace(/\b(FPSO|AIRPORT|HELIPORT|PLATFORM)\b/g, '').replace(/[^A-Z0-9]/g, '');
export function resolveBoardStop(value: string, facilities: InstallationOrAirport[]) {
  const code = resolveHeliAdminStopCode(value, facilities);
  if (code) return code;
  const key = nameId(value);
  const matches = facilities.filter(f => nameId(f.name) === key || nameId(f.shortName) === key);
  return matches.length === 1 ? matches[0] : undefined;
}
function identifiersMatch(flight: AircraftTarget, board: OperatorSchedule, row: ScheduledFlight) {
  const callsign = flightId(flight.callsign), number = flightId(row.flightNumber);
  if (!callsign || callsign === flightId(flight.hex) || callsign === flightId(flight.registration)) return false;
  if (board.operator !== 'Sumburgh Airport' && flight.helicopterOperator !== board.operator) return false;
  if (board.operator === 'Sumburgh Airport' && !/^[A-Z]{3}\d[A-Z0-9]*$/.test(callsign)) return false;
  if (number === callsign) return true;
  // Existing live-operator identification is required before adding an omitted operator prefix.
  const prefix = board.operator === 'Bristow' ? 'BHL' : board.operator === 'OHS' ? 'ULR' : board.operator === 'NHV' ? 'NHZ' : null;
  return !!prefix && flight.helicopterOperator === board.operator && callsign.startsWith(prefix) &&
    /^\d[A-Z0-9]*$/.test(number) && callsign === prefix + number;
}
function routeStops(route: string | null, facilities: InstallationOrAirport[]) {
  if (!route) return [];
  if (resolveBoardStop(route, facilities)) return [resolveBoardStop(route, facilities)];
  return route.split(/\s*(?:→|->|\/|\s–\s|\s-\s|-)\s*/).map(stop => resolveBoardStop(stop, facilities));
}

/** A dated board association, never an observed route, dispatch confirmation or rig assignment. */
export function matchFlightBoards(flight: AircraftTarget, boards: OperatorSchedule[], facilities: InstallationOrAirport[], now = Date.now()): FlightBoardMatch | null {
  if (!flight.isRotary || !Number.isFinite(flight.observedAt) || ukScheduleDate(flight.observedAt) !== ukScheduleDate(now)) return null;
  const rows = boards.filter(board => board.date === ukScheduleDate(now) && board.fetchedAt <= now + 30_000 && now - board.fetchedAt <= 5 * 60_000 &&
    SCHEDULE_BOARDS.some(source => source.operator === board.operator && source.url === board.sourceUrl && (source.bases as readonly string[]).includes(board.base)))
    .flatMap(board => board.flights.filter(row => identifiersMatch(flight, board, row)).map(row => ({ operator: board.operator,
      base: board.base, sourceUrl: board.sourceUrl, checkedAt: board.fetchedAt, row })));
  if (!rows.length) return null;
  const resolved = rows.map(match => ({ ...match, stops: routeStops(match.row.route, facilities) }));
  const destinations = new Map<string, InstallationOrAirport>();
  for (const match of resolved) for (const stop of [...match.stops, facilities.find(f => f.code === match.base)]) if (stop) destinations.set(stop.id, stop);
  const routeKeys = new Set(resolved.map(match => match.stops.length && match.stops.every(Boolean) ? match.stops.map(stop => stop!.id).join('/') : `unresolved:${match.row.route}`));
  const inactive = rows.some(({ row }) => row.actualArrival !== null || /cancel|arrived|landed|complete/i.test(row.status ?? ''));
  const simple = resolved.every(match => match.stops.length === 2 && match.stops.every(Boolean) && match.stops[0]!.id !== match.stops[1]!.id);
  const automaticDestination = !inactive && simple && routeKeys.size === 1 ? resolved[0].stops[1] : undefined;
  return { rows, routes: [...new Set(rows.map(({ row }) => row.route ?? 'Route not published'))], destinations: [...destinations.values()],
    automaticDestination, allowProjection: !inactive,
    explanation: inactive ? 'A matching board marks a completed or cancelled flight. The current leg is not established.' :
      automaticDestination ? 'Callsign matches a current published route. This is not confirmation of the flown route or an arrival.' :
      'The current leg is not established. Choose a published destination only if you know it; no leg is guessed.' };
}

export interface PublishedRouteGuide {
  from: { lat: number; lon: number }; destination: InstallationOrAirport;
  estimated?: { lat: number; lon: number }; reportAgeSeconds: number; basis: 'published route' | 'selected published destination';
}
/** Separate illustrative model. It never mutates an aircraft, its observation time, trail, alerts or live count. */
export function publishedRouteGuide(flight: AircraftTarget, match: FlightBoardMatch | null, selectedDestinationId?: string | null, now = Date.now()): PublishedRouteGuide | null {
  if (!match?.allowProjection || !flight.isRotary || flight.onGround || !Number.isFinite(flight.observedAt)) return null;
  const destination = selectedDestinationId === null ? undefined : selectedDestinationId ? match.destinations.find(f => f.id === selectedDestinationId) : match.automaticDestination;
  if (!destination || !Number.isFinite(destination.lat) || !Number.isFinite(destination.lon) ||
    (destination.isMobileUnit && (!destination.aisUpdatedAt || now - destination.aisUpdatedAt > 30 * 60_000))) return null;
  const age = (now - flight.observedAt!) / 1000;
  if (age < 0 || age > 600) return null;
  const from = { lat: flight.reportedLat ?? flight.lat, lon: flight.reportedLon ?? flight.lon };
  if (![from.lat, from.lon].every(Number.isFinite) || Math.abs(from.lat) > 90 || Math.abs(from.lon) > 180 ||
    Math.abs(destination.lat) > 90 || Math.abs(destination.lon) > 180) return null;
  const distance = calculateDistanceNm(from.lat, from.lon, destination.lat, destination.lon);
  if (distance > 300) return null;
  const guide: PublishedRouteGuide = { from, destination, reportAgeSeconds: age, basis: selectedDestinationId ? 'selected published destination' : 'published route' };
  const bearing = calculateBearingDeg(from.lat, from.lon, destination.lat, destination.lon);
  const difference = Math.abs(((flight.trackDeg - bearing + 540) % 360) - 180);
  if (age <= 45 || age > 120 || distance <= 3 || !flight.speedReported || !flight.trackReported ||
    !Number.isFinite(flight.groundSpeedKts) || !Number.isFinite(flight.trackDeg) ||
    flight.groundSpeedKts < 40 || flight.groundSpeedKts > 190 || difference > 45 || flight.turnback) return guide;
  const travelled = Math.min(flight.groundSpeedKts * age / 3600, distance - 3), angular = travelled / 3440.065;
  const rad = Math.PI / 180, lat = from.lat * rad, lon = from.lon * rad, direction = bearing * rad;
  const projectedLat = Math.asin(Math.sin(lat) * Math.cos(angular) + Math.cos(lat) * Math.sin(angular) * Math.cos(direction));
  const projectedLon = lon + Math.atan2(Math.sin(direction) * Math.sin(angular) * Math.cos(lat), Math.cos(angular) - Math.sin(lat) * Math.sin(projectedLat));
  guide.estimated = { lat: projectedLat / rad, lon: projectedLon / rad };
  return guide;
}
