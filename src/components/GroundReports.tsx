import React, { useState } from 'react';
import type { AircraftTarget, InstallationOrAirport } from '../types/radar';
import { calculateDistanceNm } from '../data/aircraftDecoder';
import { FRESH_POSITION_MS, LAST_SEEN_LIMIT_MS, reportAge } from '../utils/aircraftMemory';
import { isRotaryAircraft } from '../utils/dataQuality';
import { PublishedFlightRoute } from './PublishedFlightRoute';

/** Fixed, explicitly reported ground observations. A nearby position is not a confirmed deck landing. */
export function GroundReports({ reports, facility, facilities, compactEmpty=false }: { reports: AircraftTarget[]; facility: InstallationOrAirport; facilities?: InstallationOrAirport[]; compactEmpty?:boolean }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const now = Date.now();
  const distance = (flight: AircraftTarget) => calculateDistanceNm(facility.lat, facility.lon,
    flight.reportedLat ?? flight.lat, flight.reportedLon ?? flight.lon);
  const shown = reports.filter(f => f.onGround && isRotaryAircraft(f) && f.observedAt !== undefined &&
    f.observedAt <= now && now - f.observedAt <= LAST_SEEN_LIMIT_MS).sort((a, b) => distance(a) - distance(b));
  return <section aria-label="Ground helicopter reports" className="space-y-2">
    <h3 className="text-xs font-semibold uppercase tracking-wider text-amber-300">Ground reports · {shown.length}</h3>
    {(!compactEmpty||shown.length>0)&&<p className="text-xs text-slate-400">General traffic context. Ground status does not confirm a departure, your flight or a rig assignment.</p>}
    {shown.length === 0 ? <p className={compactEmpty?'text-xs text-slate-400':'text-sm text-slate-400'}>No recent ground helicopter reports in this view.</p> : shown.map(flight => {
      const fresh = now - flight.observedAt! <= FRESH_POSITION_MS;
      const nm = distance(flight);
      return <div key={flight.hex} className={`rounded-2xl border p-4 ${fresh ? 'border-amber-800/70 bg-amber-950/20' : 'border-dashed border-slate-700 bg-slate-900/40'}`}>
        <button aria-expanded={expanded === flight.hex} onClick={() => setExpanded(expanded === flight.hex ? null : flight.hex)} className="min-h-11 w-full text-left cursor-pointer">
          <div className="flex items-center justify-between gap-3"><strong className="font-mono text-white">{flight.callsign}</strong><span className="text-xs text-slate-300">{nm < 10 ? nm.toFixed(1) : Math.round(nm)} NM from {facility.code}</span></div>
          <p className={`mt-1 text-sm font-semibold ${fresh ? 'text-amber-200' : 'text-slate-300'}`}>{fresh ? 'Reported on ground' : 'Last reported on ground'}</p>
          <p className="mt-1 text-sm text-slate-300">{flight.typeCode} · {flight.registration}</p>
          <p className="mt-2 text-xs text-slate-400">Report {reportAge(flight.observedAt, now)} · {flight.provider ?? 'ADS-B'}{fresh ? '' : ' · Current status unknown'}</p>
        </button>
        {expanded === flight.hex && <div className="mt-3 space-y-3"><p className="text-xs leading-relaxed text-slate-400">Recorded {new Date(flight.observedAt!).toLocaleTimeString('en-GB', { timeZone: 'UTC' })} UTC · {(flight.reportedLat ?? flight.lat).toFixed(4)}, {(flight.reportedLon ?? flight.lon).toFixed(4)}. {fresh ? 'The source reported ground status at this position.' : 'This is the last ground observation, not a current position.'}</p><PublishedFlightRoute flight={flight} facility={facility} facilities={facilities} /></div>}
      </div>;
    })}
  </section>;
}
