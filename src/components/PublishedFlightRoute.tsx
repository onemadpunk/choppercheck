import React from 'react';
import type { AircraftTarget, InstallationOrAirport } from '../types/radar';
import { useFlightBoardRoute, type FlightBoardRouteState } from '../hooks/useFlightBoardRoute';
import { INSTALLATIONS_AND_AIRPORTS } from '../data/installationsAndAirports';
import { reportAge } from '../utils/aircraftMemory';

export function PublishedFlightRouteCard({ flight, state, motionEnabled = true }: { flight: AircraftTarget; state: FlightBoardRouteState; motionEnabled?: boolean }) {
  if (!state.match) return <p className="text-sm text-slate-400">{state.loading ? 'Checking current flight boards…' : state.unavailable ? 'Some flight boards are unavailable; no current match established.' : 'No current flight-board match established.'}</p>;
  const { match, guide } = state;
  return <section aria-label="Published flight-board match" className="rounded-xl border border-slate-700 bg-slate-950 p-3 space-y-2 text-sm">
    <h3 className="font-semibold text-cyan-300">Published board match · {flight.callsign}</h3>
    {match.routes.map(route => <p key={route} className="text-slate-200">{route}</p>)}
    <p className="text-slate-400">{match.explanation}</p>
    <div className="text-xs text-slate-400">{match.rows.map((row, i) => <p key={`${row.operator}:${row.base}:${row.row.id}:${i}`}><a href={row.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-cyan-300 underline">{row.operator} · {row.base}</a> · {row.row.status ?? 'Status not published'} · checked {new Date(row.checkedAt).toLocaleTimeString('en-GB',{timeZone:'UTC',hour:'2-digit',minute:'2-digit'})} UTC</p>)}</div>
    {match.allowProjection && match.destinations.length > 0 && <label className="block text-slate-300">Known destination (optional)
      <select aria-label={`Known destination for ${flight.callsign}`} value={state.destinationChoice} onChange={event => state.chooseDestination(event.target.value)} className="mt-1 block min-h-11 w-full rounded-lg border border-slate-700 bg-slate-900 px-2 text-sm text-white">
        <option value="auto">{match.automaticDestination ? `Published route: ${match.automaticDestination.shortName}` : 'Current destination not known'}</option>
        {match.destinations.map(stop => <option key={stop.id} value={stop.id}>{stop.shortName} ({stop.code}) — I know this destination</option>)}
      </select>
    </label>}
    {guide && <p className="text-amber-200">{guide.estimated && motionEnabled ? 'Estimated position during coverage gap' : 'Published route guide only'} · last real report {reportAge(flight.observedAt)}. {guide.estimated && motionEnabled ? 'Assumes a direct flight at the last reported speed; estimate stops after two minutes and before the destination.' : 'The dashed guide does not show the aircraft’s current position.'}</p>}
    {flight.onGround && <p className="text-amber-200">A board match provides published flight context. This ground report does not confirm departure or readiness to collect passengers.</p>}
  </section>;
}

export function PublishedFlightRoute({ flight, facility, facilities = INSTALLATIONS_AND_AIRPORTS, motionEnabled }: { flight: AircraftTarget; facility: InstallationOrAirport; facilities?: InstallationOrAirport[]; motionEnabled?: boolean }) {
  const state = useFlightBoardRoute(flight, facility, facilities);
  return <PublishedFlightRouteCard flight={flight} state={state} motionEnabled={motionEnabled} />;
}
