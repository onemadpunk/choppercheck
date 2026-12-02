import type { AircraftTarget } from '../types/radar';
import { isRotaryAircraft } from './dataQuality';
export const LAST_SEEN_LIMIT_MS = 10 * 60_000;
export const FRESH_POSITION_MS = 45_000;
/** Retained reports are fixed observations, never inputs to live alerts, ETAs or prediction. */
export function rememberAircraftReports(memory: Map<string, AircraftTarget>, reports: AircraftTarget[], now = Date.now()) {
  for (const report of reports) {
    if (!Number.isFinite(report.observedAt) || report.observedAt! > now || now - report.observedAt! > LAST_SEEN_LIMIT_MS) continue;
    const prior = memory.get(report.hex);
    if (!prior || report.observedAt! > prior.observedAt! ||
      (report.observedAt === prior.observedAt && (!prior.onGround || report.onGround))) memory.set(report.hex, {
      ...report, lat: report.reportedLat ?? report.lat, lon: report.reportedLon ?? report.lon, source: 'live_adsb',
    });
  }
  for (const [hex, report] of memory) if (!Number.isFinite(report.observedAt) || now - report.observedAt! > LAST_SEEN_LIMIT_MS) memory.delete(hex);
  const fresh: AircraftTarget[] = [], lastSeen: AircraftTarget[] = [], groundReports: AircraftTarget[] = [];
  for (const report of memory.values()) {
    if (report.onGround) { if (isRotaryAircraft(report)) groundReports.push(report); }
    else if (now - report.observedAt! <= FRESH_POSITION_MS) fresh.push(report);
    else if (isRotaryAircraft(report)) lastSeen.push(report);
  }
  return { fresh, lastSeen, groundReports };
}
export function reportAge(observedAt: number | undefined, now = Date.now()) {
  if (!Number.isFinite(observedAt)) return 'Age unknown';
  const seconds = Math.max(0, Math.floor((now - observedAt!) / 1000));
  return seconds < 60 ? `${seconds}s ago` : `${Math.floor(seconds / 60)}m ${seconds % 60}s ago`;
}
