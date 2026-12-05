import type { AircraftTarget, InstallationOrAirport } from '../types/radar';
import { calculateBearingDeg, calculateDistanceNm } from '../data/aircraftDecoder';
import { isRotaryAircraft } from './dataQuality';
import type { PublishedRouteGuide } from './flightBoardMatch';

export const MOTION_ESTIMATE_LIMIT_MS = 120_000;
export interface HelicopterMotion {
  lat: number; lon: number; from: { lat: number; lon: number }; ageSeconds: number;
  basis: 'last reported speed and track' | 'published route' | 'selected published destination';
  opacity: number;
}
const difference = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
const coordinate = (lat: number, lon: number) => Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lon) && Math.abs(lon) <= 180;

/** Display-only dead reckoning. Never return an AircraftTarget or mutate an observation, trail, count or alert input. */
export function helicopterMotion(flight: AircraftTarget, landingSites: InstallationOrAirport[], now = Date.now(),
  route?: PublishedRouteGuide | null): HelicopterMotion | null {
  const age = now - (flight.observedAt ?? NaN);
  if (!Number.isFinite(age) || age <= 10_000 || age > MOTION_ESTIMATE_LIMIT_MS || !isRotaryAircraft(flight) || flight.onGround ||
    !flight.speedReported || !flight.trackReported || !flight.altitudeReported || flight.turnback ||
    !Number.isFinite(flight.groundSpeedKts) || flight.groundSpeedKts < 40 || flight.groundSpeedKts > 190 ||
    !Number.isFinite(flight.trackDeg) || !Number.isFinite(flight.altitudeFt) || flight.altitudeFt < 500 ||
    (flight.verticalRateReported && Math.abs(flight.verticalRateFpm) > 700) ||
    (Number.isFinite(flight.rollDeg) && Math.abs(flight.rollDeg!) > 10)) return null;
  if (flight.source === 'dead_reckoning' && !coordinate(flight.reportedLat!, flight.reportedLon!)) return null;
  const from = { lat: flight.reportedLat ?? flight.lat, lon: flight.reportedLon ?? flight.lon };
  if (!coordinate(from.lat, from.lon)) return null;
  // These are conservative display guards, not validated flight/approach classifications.
  const sites = landingSites.filter(site => coordinate(site.lat, site.lon) &&
    (!site.isMobileUnit || (site.aisUpdatedAt && site.aisUpdatedAt <= now + 30_000 && now - site.aisUpdatedAt <= 30 * 60_000)));
  if (sites.some(site => calculateDistanceNm(from.lat, from.lon, site.lat, site.lon) <= 3)) return null;
  const recent = flight.trail.filter(p => coordinate(p.lat, p.lon) && Number.isFinite(p.timestamp) &&
    p.timestamp <= flight.observedAt! && flight.observedAt! - p.timestamp <= 60_000)
    .sort((a,b) => a.timestamp - b.timestamp).slice(-3);
  if (recent.length === 3) {
    const [a,b,c] = recent;
    if (b.timestamp - a.timestamp >= 2000 && c.timestamp - b.timestamp >= 2000 &&
      calculateDistanceNm(a.lat,a.lon,b.lat,b.lon) >= 0.05 && calculateDistanceNm(b.lat,b.lon,c.lat,c.lon) >= 0.05) {
      const first = calculateBearingDeg(a.lat,a.lon,b.lat,b.lon), last = calculateBearingDeg(b.lat,b.lon,c.lat,c.lon);
      if (difference(first,last) > 20 || difference(last,flight.trackDeg) > 25) return null;
    }
  }
  const distance = flight.groundSpeedKts * age / 3_600_000, angular = distance / 3440.065;
  const rad = Math.PI / 180, lat = from.lat * rad, lon = from.lon * rad, direction = flight.trackDeg * rad;
  const projectedLat = Math.asin(Math.sin(lat) * Math.cos(angular) + Math.cos(lat) * Math.sin(angular) * Math.cos(direction));
  const projectedLon = lon + Math.atan2(Math.sin(direction) * Math.sin(angular) * Math.cos(lat), Math.cos(angular) - Math.sin(lat) * Math.sin(projectedLat));
  const estimated = route?.estimated ?? { lat: projectedLat / rad, lon: ((projectedLon / rad + 540) % 360) - 180 };
  if (!coordinate(estimated.lat, estimated.lon) || sites.some(site => calculateDistanceNm(estimated.lat, estimated.lon, site.lat, site.lon) <= 3)) return null;
  const pathLength = calculateDistanceNm(from.lat, from.lon, estimated.lat, estimated.lon);
  const pathBearing = calculateBearingDeg(from.lat, from.lon, estimated.lat, estimated.lon);
  if (route?.estimated && (!coordinate(route.from.lat,route.from.lon) ||
    calculateDistanceNm(from.lat,from.lon,route.from.lat,route.from.lon) > 0.1 ||
    Math.abs(route.reportAgeSeconds - age / 1000) > 3 || pathLength > distance + 0.1 || difference(pathBearing,flight.trackDeg) > 45)) return null;
  if (sites.some(site => {
    const angularToSite = calculateDistanceNm(from.lat,from.lon,site.lat,site.lon) / 3440.065;
    const bearingDifference = (calculateBearingDeg(from.lat,from.lon,site.lat,site.lon) - pathBearing) * rad;
    const across = Math.asin(Math.sin(angularToSite) * Math.sin(bearingDifference)) * 3440.065;
    const along = Math.atan2(Math.sin(angularToSite) * Math.cos(bearingDifference), Math.cos(angularToSite)) * 3440.065;
    return along >= 0 && along <= pathLength && Math.abs(across) <= 3;
  })) return null;
  return { ...estimated, from, ageSeconds: age / 1000, basis: route?.estimated ? route.basis : 'last reported speed and track',
    opacity: 0.7 - age / MOTION_ESTIMATE_LIMIT_MS * 0.35 };
}
