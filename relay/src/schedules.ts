import type { OperatorSchedule, ScheduledFlight, ScheduleOperator } from '../../src/types/schedules';

export const SCHEDULE_SOURCES: Record<ScheduleOperator, string> = {
  Bristow: 'https://www.bristowgroup.com/flight-status',
  OHS: 'https://ultimate-aviation.net/flight-times/',
  NHV: 'https://flights.nhv.be/',
};
const BRISTOW_BASES = new Set(['EGPD', 'EGPB', 'EGSH', 'ENBR', 'ENZV', 'ENFL', 'ENHF', 'ENSS']);
const OHS_BASES: Record<string, string> = { EGPD: 'ABZ', EGPB: 'LSI' };
export function scheduleSupported(operator: ScheduleOperator, base: string) {
  return operator === 'Bristow' ? BRISTOW_BASES.has(base)
    : operator === 'OHS' && Object.hasOwn(OHS_BASES, base);
}
const clean = (value: unknown): string | null => typeof value === 'string' && value.trim() &&
  !/^(none|null|n\/a|--:--)$/i.test(value.trim()) ? value.replace(/\s+/g, ' ').trim().slice(0, 400) : null;
const time = (value: unknown) => typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value.trim()) ? value.trim() : null;
function text(html: string) {
  return html.replace(/<[^>]*>/g, ' ').replace(/&(?:nbsp|amp|lt|gt|quot|apos|#39|#\d+|#x[\da-f]+);/gi, entity => {
    const named: Record<string, string> = { '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&#39;': "'" };
    if (named[entity.toLowerCase()]) return named[entity.toLowerCase()];
    const code = entity.startsWith('&#x') ? parseInt(entity.slice(3), 16) : parseInt(entity.slice(2), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  }).replace(/\s+/g, ' ').trim();
}
export function parseBristowSchedule(data: unknown): ScheduledFlight[] {
  if (!Array.isArray(data) || data.length > 500 || data.some(row => !row || typeof row !== 'object' || !clean(row.flight)))
    throw new Error('Unrecognised Bristow response');
  return data.map((row, index) => ({ id: `Bristow-${index}`, flightNumber: clean(row.flight)!, route: clean(row.routing),
    scheduledDeparture: time(row.std), actualDeparture: time(row.atd), estimatedArrival: time(row.eta),
    actualArrival: null, status: clean(row.status), notes: null }));
}
export function parseOhsSchedule(data: unknown): { flights: ScheduledFlight[]; updated: string | null } {
  if (!Array.isArray(data) || !Array.isArray(data[0]) || data[0].length > 500) throw new Error('Unrecognised OHS response');
  const flights = data[0].map((row: unknown, index: number) => {
    if (typeof row !== 'string') throw new Error('Unrecognised OHS row');
    const cells = [...row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(match => match[1]);
    if (cells.length !== 6 || !clean(text(cells[0]))) throw new Error('Unrecognised OHS columns');
    const departed = /glyphicon-ok\b/.test(cells[2]), arrived = /glyphicon-ok\b/.test(cells[4]);
    const notes = clean(text(cells[5]));
    return { id: `OHS-${index}`, flightNumber: clean(text(cells[0]))!, route: clean(text(cells[3])),
      scheduledDeparture: departed ? null : time(text(cells[2])), actualDeparture: departed ? time(text(cells[2])) : null,
      estimatedArrival: arrived ? null : time(text(cells[4])), actualArrival: arrived ? time(text(cells[4])) : null,
      status: /cancel/i.test(notes ?? '') ? 'Cancelled' : arrived ? 'Arrived' : departed ? 'Departed' : 'Scheduled', notes };
  });
  return { flights, updated: clean(data[2]) };
}
export function validScheduleDate(date: string, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = Date.parse(date + 'T12:00:00Z');
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === date && Math.abs(day - now) <= 3 * 86400_000;
}
/** Public operator board requests only; no passenger, account, notification or location endpoints. */
export async function collectSchedule(operator: ScheduleOperator, base: string, date: string,
  fetcher: typeof fetch, now = Date.now()): Promise<OperatorSchedule> {
  if (!scheduleSupported(operator, base)) throw new Error('Unsupported schedule base');
  const init = { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json', 'User-Agent': 'ChopperCheck (choppercheck.com)' } };
  let flights: ScheduledFlight[], sourceUpdatedLabel: string | null = null;
  if (operator === 'Bristow') {
    const [year, month, day] = date.split('-');
    const monthName = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][Number(month) - 1];
    const url = new URL('https://www.bristowgroup.com/api/v1/flight-tracker/flights');
    url.search = new URLSearchParams({ base, date: `${day}-${monthName}-${year}` }).toString();
    const response = await fetcher(url.toString(), init);
    if (!response.ok) throw new Error('Bristow unavailable');
    flights = parseBristowSchedule(await response.json());
  } else if (operator === 'OHS') {
    const response = await fetcher('https://ultimate-aviation.net/wp-content/plugins/babcockflights/inc/ajax.php', {
      ...init, method: 'POST', headers: { ...init.headers, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ action: 'get_flights', fdate: date, airport: OHS_BASES[base] }).toString(),
    });
    if (!response.ok) throw new Error('OHS unavailable');
    const parsed = parseOhsSchedule(JSON.parse((await response.text()).replace(/^<\?php\s*/, '')));
    flights = parsed.flights; sourceUpdatedLabel = parsed.updated;
  } else {
    // NHV's public response has no requested-date contract verified yet. Keep its official board available.
    throw new Error('NHV schedule adapter not verified');
  }
  return { operator, base, date, fetchedAt: now, sourceUpdatedLabel, sourceUrl: SCHEDULE_SOURCES[operator], flights };
}
