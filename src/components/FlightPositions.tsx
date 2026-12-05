import React, { useMemo, useState } from 'react';
import type { AircraftTarget, InstallationOrAirport } from '../types/radar';
import { calculateDistanceNm } from '../data/aircraftDecoder';
import { isRotaryAircraft } from '../utils/dataQuality';
import { LAST_SEEN_LIMIT_MS, reportAge } from '../utils/aircraftMemory';
import { GroundReports } from './GroundReports';
import { PublishedFlightRoute } from './PublishedFlightRoute';
import { INSTALLATIONS_AND_AIRPORTS } from '../data/installationsAndAirports';
import { TrackingStatus } from './TrackingStatus';
import { OffshoreCheckStatus } from './OffshoreCheckStatus';
import type { OffshoreCheck } from '../types/coverage';

export function FlightPositions({ flights, lastSeenFlights, groundReports = [], facility, facilities = INSTALLATIONS_AND_AIRPORTS, feedState, offshoreChecks, motionEnabled, onSelectFlight }: {
  flights: AircraftTarget[]; lastSeenFlights: AircraftTarget[]; groundReports?: AircraftTarget[]; facility: InstallationOrAirport;
  facilities?: InstallationOrAirport[];
  offshoreChecks?: OffshoreCheck[];
  motionEnabled?: boolean;
  feedState: 'loading' | 'available' | 'partial' | 'unavailable'; onSelectFlight: (flight: AircraftTarget) => void;
}) {
  const [search, setSearch] = useState('');
  const [nearOnly, setNearOnly] = useState(true);
  const [expanded, setExpanded] = useState<string | null>(null);
  const now = Date.now();
  const distance = (flight: AircraftTarget) => calculateDistanceNm(facility.lat, facility.lon, flight.reportedLat ?? flight.lat, flight.reportedLon ?? flight.lon);
  const filtered = useMemo(() => {
    const match = (flight: AircraftTarget) => isRotaryAircraft(flight) && (!nearOnly || distance(flight) <= 50) &&
      `${flight.callsign} ${flight.registration} ${flight.typeCode} ${flight.typeFullName} ${flight.operator}`.toLowerCase().includes(search.toLowerCase().trim());
    return { fresh: flights.filter(match).sort((a,b) => distance(a) - distance(b)), ground: groundReports.filter(match),
      retained: lastSeenFlights.filter(flight => match(flight) && flight.observedAt !== undefined && now - flight.observedAt <= LAST_SEEN_LIMIT_MS).sort((a,b) => (b.observedAt ?? 0) - (a.observedAt ?? 0)) };
  }, [flights, lastSeenFlights, groundReports, facility, nearOnly, search, now]);
  return <section aria-label="Helicopter positions" className="space-y-4">
    <OffshoreCheckStatus checks={offshoreChecks} />
    {[...flights,...lastSeenFlights,...groundReports].some(f=>f.identityReference?.sourceName.startsWith('Mictronics')) && <p className="text-[11px] text-slate-400">Aircraft identities: <a href="https://github.com/Mictronics/aircraft-database" target="_blank" rel="noopener noreferrer" className="underline">Mictronics</a> · <a href="/aircraft-directory/LICENSE.txt" target="_blank" rel="noopener noreferrer" className="underline">ODC-By</a></p>}
    <div><h2 className="text-xl font-bold text-white">Helicopter positions</h2><p className="mt-1 text-sm text-slate-400">Reports from the current coverage area. Proximity does not confirm a destination.</p></div>
    <label className="block text-xs text-slate-400">Find a helicopter
      <input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Callsign, registration or operator" className="mt-1 w-full min-h-12 rounded-xl border border-slate-700 bg-slate-900 px-4 text-base text-white" />
    </label>
    <div className="flex flex-wrap gap-2">{[{ label: `Within 50 NM of ${facility.code}`, near: true }, { label: 'Loaded coverage', near: false }].map(option => <button key={option.label} aria-pressed={nearOnly === option.near} onClick={() => setNearOnly(option.near)} className={`min-h-10 rounded-full px-4 text-sm font-semibold cursor-pointer ${nearOnly === option.near ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>{option.label}</button>)}</div>
    {(feedState === 'partial' || feedState === 'unavailable') && <p role="status" className="rounded-xl border border-amber-900/70 bg-amber-950/20 p-3 text-xs text-amber-200">{feedState === 'unavailable' ? 'Aircraft feeds are unavailable. Previous reports may still appear below.' : 'Some aircraft sources are unavailable. Coverage is incomplete.'}</p>}
    <div className="space-y-2"><h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Airborne reports · {filtered.fresh.length}</h3>
      {filtered.fresh.length === 0 ? <p className="rounded-2xl border border-slate-800 bg-slate-900/60 p-4 text-sm text-slate-400">{feedState === 'loading' ? 'Looking for helicopter reports…' : 'No fresh helicopter reports match this view.'}</p> : filtered.fresh.map(flight => <button key={flight.hex} onClick={() => onSelectFlight(flight)} className="w-full rounded-2xl border border-slate-700/70 bg-slate-900/70 p-4 text-left cursor-pointer hover:border-cyan-700">
        <div className="flex items-center justify-between gap-3"><span className="font-mono font-bold text-white">{flight.callsign}</span><span className="text-xs text-cyan-300">{Math.round(distance(flight))} NM · Details →</span></div>
        <p className="mt-1 text-sm text-slate-300">{flight.typeCode} · {flight.registration}</p>
        <p className="mt-2 text-xs text-slate-400">Report {reportAge(flight.observedAt)} · {flight.provider ?? 'ADS-B'}</p>
      </button>)}
    </div>
    <GroundReports reports={filtered.ground} facility={facility} facilities={facilities} />
    <div className="space-y-2"><h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Last seen · {filtered.retained.length}</h3><p className="text-xs text-slate-500">Fixed reports from the last 10 minutes. Current location and flight status are unknown.</p>
      {filtered.retained.map(flight => <div key={flight.hex} className="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-4 text-slate-400">
        <button aria-expanded={expanded === flight.hex} onClick={() => setExpanded(expanded === flight.hex ? null : flight.hex)} className="flex min-h-10 w-full items-center justify-between gap-3 text-left cursor-pointer"><span><strong className="font-mono">{flight.callsign}</strong><span className="mt-1 block text-xs">{flight.registration} · last report {reportAge(flight.observedAt)}</span></span><span className="text-xs">{expanded === flight.hex ? 'Hide' : 'Report'}</span></button>
        {expanded === flight.hex && <div className="mt-3 space-y-3"><p className="text-xs leading-relaxed">Recorded at {new Date(flight.observedAt!).toLocaleTimeString('en-GB', { timeZone: 'UTC' })} UTC · {(flight.reportedLat ?? flight.lat).toFixed(4)}, {(flight.reportedLon ?? flight.lon).toFixed(4)} · {Math.round(distance(flight))} NM from {facility.code}. Source: {flight.provider ?? 'ADS-B'}. This report is not a live position.</p>
          <PublishedFlightRoute flight={flight} facility={facility} facilities={facilities} motionEnabled={motionEnabled} />
          <TrackingStatus flight={flight} sites={facilities} enabled={motionEnabled} />
          <button onClick={() => onSelectFlight(flight)} className="min-h-11 rounded-lg border border-slate-600 px-3 text-sm text-cyan-300">View report and route context on map</button>
        </div>}
      </div>)}
    </div>
  </section>;
}
