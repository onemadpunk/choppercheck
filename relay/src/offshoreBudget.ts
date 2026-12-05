export const RADIXWAVE_MONTHLY_CEILING = 24_000;
export const RADIXWAVE_RESERVE = 1_000;
const DAY = 86400_000, HOUR = 3600_000;
const NIGHT_WEIGHT = 0.125;
export const OFFSHORE_AREAS = {
  'north-sea': { label: 'North Sea / West of Shetland', south: 56.8, north: 62.5, west: -5.5, east: 6.5 },
  'norwegian-sea': { label: 'Norwegian offshore waters', south: 62, north: 69, west: 0.5, east: 13.5 },
} as const;
export type OffshoreArea = keyof typeof OFFSHORE_AREAS;
export const areaForRegion = (region: string): OffshoreArea | null => region === 'north-sea' ? 'north-sea' : region === 'norway-central' ? 'norwegian-sea' : null;
export function monthEnd(now: number) {
  const date = new Date(now);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
}
function weightedMonth(now: number) {
  const elapsed = now - Math.floor(now / DAY) * DAY;
  const daytime = elapsed >= 5 * HOUR && elapsed < 19 * HOUR;
  const weightedDay = 14 * HOUR + 10 * HOUR * NIGHT_WEIGHT;
  const weightedElapsed = Math.min(elapsed, 5 * HOUR) * NIGHT_WEIGHT +
    Math.max(0, Math.min(elapsed - 5 * HOUR, 14 * HOUR)) + Math.max(0, elapsed - 19 * HOUR) * NIGHT_WEIGHT;
  const fullDays = Math.floor((monthEnd(now) - (Math.floor(now / DAY) + 1) * DAY) / DAY);
  const date = new Date(now), start = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1);
  return { daytime, total: (monthEnd(now) - start) / DAY * weightedDay,
    remaining: fullDays * weightedDay + weightedDay - weightedElapsed };
}
/** UTC priority window, not a daylight or permission-to-fly calculation. */
export function monthlyQueryDelay(now: number, remainingUnits: number): number {
  if (remainingUnits <= 0) return monthEnd(now) - now;
  const { daytime, remaining } = weightedMonth(now);
  const minimum = daytime ? 75_000 : 600_000;
  return Math.ceil(Math.max(minimum, remaining / remainingUnits / (daytime ? 1 : NIGHT_WEIGHT)));
}

/** Spend only the unused portion released by elapsed time; future days retain their allocation.
 * Hysteresis keeps fast collection running until the accumulated surplus is nearly spent.
 * The caller still persists every reservation and enforces the independent hard monthly cap.
 */
export function radixwaveQueryPlan(now: number, remainingUnits: number, ceiling: number, wasBurst = false,
  options: { nightScout?: boolean; additionalHelicopter?: boolean } = {}) {
  const month = weightedMonth(now);
  const released = ceiling > 0 ? Math.floor(ceiling * (month.total - month.remaining) / month.total) : 0;
  const unusedReleasedUnits = Math.max(0, released - (ceiling - remainingUnits));
  const burst = remainingUnits > 0 && (month.daytime || (options.nightScout === true && options.additionalHelicopter === true)) &&
    unusedReleasedUnits >= (wasBurst ? 10 : 120);
  const scout = !month.daytime && options.nightScout === true && remainingUnits > 0 && unusedReleasedUnits >= 10;
  return { burst, scout, unusedReleasedUnits,
    delayMs: burst ? 10_000 : scout ? 60_000 : monthlyQueryDelay(now, remainingUnits) };
}
