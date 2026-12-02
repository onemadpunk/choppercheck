import { SCHEDULE_BOARDS, supportsSchedule, supportsScheduleDate, type OperatorSchedule, type ScheduledFlight, type ScheduleSource } from '../../src/types/schedules';

export const SCHEDULE_SOURCES = Object.fromEntries(SCHEDULE_BOARDS.map(board => [board.operator, board.url])) as Record<ScheduleSource, string>;
const OHS_BASES: Record<string, string> = { EGPD: 'ABZ', EGPB: 'LSI' };
export const scheduleSupported = supportsSchedule;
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

const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
/** HIAL publishes the current board without a year or historical date selector. */
export function parseSumburghSchedule(html: string, date: string): ScheduledFlight[] {
  if (html.length > 1_000_000) throw new Error('Airport board too large');
  const flights: ScheduledFlight[] = [];
  let datedRows = 0;
  for (const direction of ['arrival', 'departure'] as const) {
    const id = direction === 'arrival' ? 'arrivals' : 'departures';
    const section = html.match(new RegExp(`<div\\b[^>]*\\bid=["']${id}["'][^>]*>\\s*(<table\\b[\\s\\S]*?<\\/table>)`, 'i'))?.[1];
    if (!section) throw new Error('Airport movement table unavailable');
    const headers = [...section.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/gi)].map(match => text(match[1]));
    if (headers.join('|') !== `Flight No.|Scheduled|${direction === 'arrival' ? 'From' : 'To'}|Status`)
      throw new Error('Unrecognised airport columns');
    const rows = [...section.matchAll(/<tr\b([^>]*)>([\s\S]*?)<\/tr>/gi)];
    if (rows.length > 501) throw new Error('Airport board too large');
    for (const [index, match] of rows.entries()) {
      if (/<th\b/i.test(match[2]) || /data-table__mobile-heading/.test(match[1])) continue;
      const cells = [...match[2].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(match => text(match[1]));
      if (cells.length !== 4) throw new Error('Unrecognised airport movement');
      const published = cells[1].match(/^(\d{1,2})(?:st|nd|rd|th)? ([A-Za-z]+) ((?:[01]\d|2[0-3]):[0-5]\d)$/);
      if (!published) throw new Error('Airport movement has no published date');
      const month = MONTHS.findIndex(month => month.toLowerCase() === published[2].toLowerCase()) + 1;
      if (Number(date.slice(5, 7)) !== month || Number(date.slice(8)) !== Number(published[1])) continue;
      datedRows++;
      // Retain only recognised offshore helicopter flight prefixes. Do not turn airline flights into helicopters.
      if (!/^(?:BHL|ULR|HKS|NHZ)\d[A-Z0-9]*$/i.test(cells[0])) continue;
      const status = clean(cells[3]);
      const actual = status?.match(direction === 'arrival' ? /^Landed at (\d{2}:\d{2})$/i : /^Departed at (\d{2}:\d{2})$/i);
      const expected = status?.match(/^Expected at (\d{2}:\d{2})$/i);
      const place = clean(cells[2]);
      flights.push({ id: `Sumburgh-${direction}-${index}`, flightNumber: cells[0], direction,
        route: place ? direction === 'arrival' ? `${place} → Sumburgh` : `Sumburgh → ${place}` : null,
        scheduledDeparture: direction === 'departure' ? published[3] : null,
        scheduledArrival: direction === 'arrival' ? published[3] : null,
        estimatedDeparture: direction === 'departure' ? time(expected?.[1]) : null,
        estimatedArrival: direction === 'arrival' ? time(expected?.[1]) : null,
        actualDeparture: direction === 'departure' ? time(actual?.[1]) : null,
        actualArrival: direction === 'arrival' ? time(actual?.[1]) : null,
        status, notes: null });
    }
  }
  if (!datedRows) throw new Error('Airport board is not dated for the requested day');
  return flights.sort((a, b) => (a.scheduledDeparture ?? a.scheduledArrival ?? '').localeCompare(b.scheduledDeparture ?? b.scheduledArrival ?? ''));
}

/** NHV labels ScheduleDepartureTime / ScheduleArrivalTime as ETD / ETA, never actual times. */
export function parseNhvSchedule(data: unknown, date: string): ScheduledFlight[] {
  if (!Array.isArray(data) || data.length > 500) throw new Error('Unrecognised NHV board');
  const publishedTime = (value: unknown) => {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(value) || !Number.isFinite(Date.parse(value)))
      throw new Error('Unrecognised NHV time');
    return value;
  };
  return data.flatMap((row, index) => {
    if (!row || typeof row !== 'object' || !clean(row.FlightNumber) || !Array.isArray(row.Routing) || row.Routing.length > 50 ||
      row.Routing.some((stop: unknown) => !stop || typeof stop !== 'object' || !clean((stop as { PlaceName?: unknown }).PlaceName)))
      throw new Error('Unrecognised NHV flight');
    const departure = publishedTime(row.ScheduleDepartureTime), arrival = publishedTime(row.ScheduleArrivalTime);
    if (!departure) throw new Error('NHV flight has no dated departure');
    if (row.Customer === 'NHV' || departure.slice(0, 10) !== date) return [];
    return [{ id: `NHV-${index}`, flightNumber: clean(row.FlightNumber)!,
      route: clean(row.Routing.map((stop: { PlaceName: string }) => stop.PlaceName).join(' / ')),
      scheduledDeparture: null, estimatedDeparture: departure.slice(11, 16), actualDeparture: null,
      scheduledArrival: null, estimatedArrival: arrival?.slice(11, 16) ?? null, actualArrival: null,
      status: clean(row.Status), notes: null }];
  });
}
export function validScheduleDate(date: string, now = Date.now()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = Date.parse(date + 'T12:00:00Z');
  return Number.isFinite(day) && new Date(day).toISOString().slice(0, 10) === date && Math.abs(day - now) <= 3 * 86400_000;
}
/** Public operator board requests only; no passenger, account, notification or location endpoints. */
export async function collectSchedule(operator: ScheduleSource, base: string, date: string,
  fetcher: typeof fetch, now = Date.now()): Promise<OperatorSchedule> {
  if (!scheduleSupported(operator, base) || !validScheduleDate(date, now) || !supportsScheduleDate(operator, date, now)) throw new Error('Unsupported schedule base or date');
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
  } else if (operator === 'Sumburgh Airport') {
    const response = await fetcher(SCHEDULE_SOURCES[operator], { ...init, headers: { ...init.headers, Accept: 'text/html' } });
    if (!response.ok) throw new Error('Airport board unavailable');
    flights = parseSumburghSchedule(await response.text(), date);
  } else if (operator === 'NHV') {
    const response = await fetcher('https://flights.nhv.be/api/public/schedule/ABZ', init);
    if (!response.ok) throw new Error('NHV unavailable');
    flights = parseNhvSchedule(await response.json(), date);
  } else {
    throw new Error('Schedule adapter unavailable');
  }
  return { operator, base, date, fetchedAt: now, sourceUpdatedLabel, sourceUrl: SCHEDULE_SOURCES[operator], flights };
}
