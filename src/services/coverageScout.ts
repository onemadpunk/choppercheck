import { decodeAircraftType } from '../data/aircraftDecoder';

const epoch = (value: number) => value < 1e12 ? value * 1000 : value;
export const isScoutNight = (now: number) => { const hour = new Date(now).getUTCHours(); return hour < 5 || hour >= 19; };
/** Compare observations, never map extrapolations or retained reports. Unknown altitude is not airborne evidence. */
export function freshScoutReport(a: any, stamp: number, now: number): boolean {
  return Number.isFinite(stamp) && Number.isFinite(a?.seen_pos) && a.seen_pos >= 0 &&
    now - epoch(stamp) + a.seen_pos * 1000 <= 45_000 && epoch(stamp) - a.seen_pos * 1000 <= now + 5_000 &&
    /^[0-9a-f]{6}$/i.test(a?.hex ?? '') && Number.isFinite(a?.lat) && Math.abs(a.lat) <= 90 &&
    Number.isFinite(a?.lon) && Math.abs(a.lon) <= 180;
}
export function flyingScoutHelicopter(a: any): boolean {
  return a?.alt_baro !== 'ground' && (Number.isFinite(a?.alt_baro) || Number.isFinite(a?.alt_geom)) &&
    !String(a?.category ?? '').startsWith('C') && a?.type !== 'adsb_icao_nt' && a?.type !== 'tisb_other' &&
    (a?.category === 'A7' || decodeAircraftType(a?.t).isRotary);
}
/** A successful but incomplete feed does not establish universal absence; these are extra reports in the loaded inputs. */
export function additionalScoutHelicopters(feeds: any[], now: number): string[] {
  const seen = new Set<string>();
  for (const f of feeds) if (f?.source !== 'radixwave') for (const a of f?.ac ?? []) {
    if (freshScoutReport(a, f.now, now)) seen.add(a.hex.toLowerCase());
  }
  return [...new Set<string>(feeds.filter(f => f?.source === 'radixwave').flatMap(f => (f.ac ?? [])
    .filter((a: any) => freshScoutReport(a, f.now, now) && flyingScoutHelicopter(a) && !seen.has(a.hex.toLowerCase()))
    .map((a: any) => a.hex.toLowerCase())))].slice(0, 250);
}
