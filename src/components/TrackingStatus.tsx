import React from 'react';
import type { AircraftTarget, InstallationOrAirport } from '../types/radar';
import type { PublishedRouteGuide } from '../utils/flightBoardMatch';
import { helicopterMotion } from '../utils/helicopterMotion';
import { reportAge } from '../utils/aircraftMemory';

export function TrackingStatus({ flight, sites, route, enabled = true }: { flight: AircraftTarget; sites: InstallationOrAirport[]; route?: PublishedRouteGuide | null; enabled?: boolean }) {
  const now = Date.now(), candidate = helicopterMotion(flight, sites, now, route), motion = enabled ? candidate : null, age = now - (flight.observedAt ?? NaN);
  const fresh = Number.isFinite(age) && age >= 0 && age <= 45_000;
  const heading = motion ? 'Estimated movement' : flight.onGround ? fresh ? 'Reported on ground' : 'Last reported on ground' : fresh ? 'Fresh position report' : 'Last seen';
  return <section aria-label="Tracking status" className={`rounded-lg border p-3 text-xs leading-relaxed ${motion ? 'border-amber-700/60 bg-amber-950/20 text-amber-100' : 'border-slate-700 bg-slate-950/40 text-slate-300'}`}>
    <p className="font-semibold">{heading} · last real report {reportAge(flight.observedAt, now)}</p>
    {motion ? <p className="mt-1">Faded marker uses {motion.basis}. Assumes steady flight; reliability decreases as this report ages. Stops after two minutes.</p>
      : candidate && !enabled ? <p className="mt-1">Longer movement estimates are switched off.</p>
      : !fresh ? <p className="mt-1">The recorded position stays fixed.</p>
      : <p className="mt-1">{flight.onGround ? 'Ground status does not confirm a departure or passenger collection.' : 'Source: ' + (flight.provider ?? 'ADS-B') + '. Longer movement estimates are unavailable for this report.'}</p>}
    {!fresh && <p className="mt-1 text-[11px]">Coverage gap · current position unknown. Values below belong to the last real report.</p>}
  </section>;
}
