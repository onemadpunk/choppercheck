import { useEffect, useState } from 'react';
import type { AircraftTarget, InstallationOrAirport } from '../types/radar';
import { SCHEDULE_BOARDS, ukScheduleDate, type OperatorSchedule } from '../types/schedules';
import { fetchOperatorSchedule } from '../services/scheduleService';
import { calculateDistanceNm } from '../data/aircraftDecoder';
import { startVisiblePolling } from '../utils/visiblePolling';
import { matchFlightBoards, publishedRouteGuide, type FlightBoardMatch, type PublishedRouteGuide } from '../utils/flightBoardMatch';

// Session-only user choices follow a report from Flights to Map, expire after ten minutes,
// and are never treated as operator confirmation or written into measured aircraft data.
const destinationChoices = new Map<string, { destination: string; expiresAt: number }>();

export interface FlightBoardRouteState {
  loading: boolean; unavailable: boolean; match: FlightBoardMatch | null; guide: PublishedRouteGuide | null;
  destinationChoice: string; chooseDestination: (value: string) => void;
}
export function useFlightBoardRoute(flight: AircraftTarget | null, facility: InstallationOrAirport, facilities: InstallationOrAirport[]): FlightBoardRouteState {
  const [boards, setBoards] = useState<OperatorSchedule[]>([]);
  const [loading, setLoading] = useState(false), [unavailable, setUnavailable] = useState(false);
  const [, refreshChoice] = useState(0);
  const now = Date.now(), date = ukScheduleDate(now);
  const identity = flight ? `${flight.hex}:${flight.callsign}:${date}` : '';
  const eligible = !!flight?.isRotary && ['Bristow','OHS','NHV','CHC'].includes(flight.helicopterOperator ?? '');
  const supportedBases = new Set<string>(SCHEDULE_BOARDS.flatMap(board => [...board.bases]));
  const nearest = flight && facilities.filter(f => supportedBases.has(f.code)).map(f => ({ f,
    distance: calculateDistanceNm(flight.reportedLat ?? flight.lat, flight.reportedLon ?? flight.lon, f.lat, f.lon) }))
    .filter(item => item.distance <= 250).sort((a,b) => a.distance - b.distance)[0]?.f.code;
  const requestedBases = eligible ? [...new Set([nearest, facility.primaryShoreBase].filter((base): base is string => !!base && supportedBases.has(base)))].slice(0, 2) : [];
  const basesKey = requestedBases.sort().join(','), operator = flight?.helicopterOperator;
  useEffect(() => {
    setBoards([]); setUnavailable(false); setLoading(false);
    if (!identity || !basesKey) return;
    return startVisiblePolling(async signal => {
      setLoading(true);
      const results = await Promise.allSettled(basesKey.split(',').flatMap(base => SCHEDULE_BOARDS
        .filter(board => (board.operator === operator || board.operator === 'Sumburgh Airport') && (board.bases as readonly string[]).includes(base))
        .map(board => fetchOperatorSchedule(board.operator, base, date))));
      if (signal.aborted) return;
      setBoards(results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []));
      setUnavailable(results.some(result => result.status === 'rejected'));
      setLoading(false);
    }, 120_000);
  }, [identity, basesKey, operator, date]);
  const match = flight ? matchFlightBoards(flight, boards, facilities, now) : null;
  const choice = destinationChoices.get(identity);
  const destinationChoice = choice && choice.expiresAt > now && (choice.destination === 'auto' || match?.destinations.some(f => f.id === choice.destination)) ? choice.destination : 'auto';
  const guide = flight ? publishedRouteGuide(flight, match, destinationChoice === 'auto' ? undefined : destinationChoice || null, now) : null;
  return { loading, unavailable, match, guide, destinationChoice,
    chooseDestination: destination => {
      destinationChoices.set(identity, { destination, expiresAt: Date.now() + 600_000 });
      if (destinationChoices.size > 60) destinationChoices.delete(destinationChoices.keys().next().value!);
      refreshChoice(value => value + 1);
    } };
}
