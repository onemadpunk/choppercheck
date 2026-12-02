import test from 'node:test';
import assert from 'node:assert/strict';
import { collectSchedule, parseBristowSchedule, parseOhsSchedule, parseSumburghSchedule, parseNhvSchedule, scheduleSupported, validScheduleDate } from '../relay/src/schedules';
import { supportsScheduleDate, ukScheduleDate } from '../src/types/schedules';
import { FlightPool } from '../relay/src/flightPool';
import { fetchOperatorSchedule } from '../src/services/scheduleService';

const start = Date.parse('2026-11-30T12:00:00Z');
const bristow = [{ flight: '64B', routing: 'EGPD / PBLJ / EGPD', std: '14:00', atd: '16:23', eta: '19:03', status: 'Inbound' }];
test('Bristow preserves published times and status without turning ETA into an actual arrival', () => {
  const [row] = parseBristowSchedule(bristow);
  assert.equal(row.scheduledDeparture, '14:00'); assert.equal(row.actualDeparture, '16:23');
  assert.equal(row.estimatedArrival, '19:03'); assert.equal(row.actualArrival, null); assert.equal(row.status, 'Inbound');
  assert.equal(parseBristowSchedule([{ ...bristow[0], routing: 'None', std: 'TBC' }])[0].route, null);
  assert.throws(() => parseBristowSchedule({ error: 'unavailable' }));
  assert.throws(() => parseBristowSchedule(['errors']));
  assert.deepEqual(parseBristowSchedule([]), []);
});
test('OHS uses its actual-time markers and cancellation text, without fabricating STD or arrival', () => {
  const arrived = '<tr><td>82E</td><td>Customer</td><td>10:14<span class="glyphicon glyphicon-ok"></span></td><td>Sumburgh-Magnus-Sumburgh</td><td>13:13<span class="glyphicon glyphicon-ok"></span></td><td></td></tr>';
  const cancelled = '<tr><td>803M</td><td>Customer</td><td>TBC</td><td>Ninian &amp; Central</td><td></td><td>Cancelled</td></tr>';
  const { flights, updated } = parseOhsSchedule([[arrived, cancelled], [], 'Monday at 22:00 (operator time)']);
  assert.equal(flights[0].status, 'Arrived'); assert.equal(flights[0].scheduledDeparture, null);
  assert.equal(flights[0].actualDeparture, '10:14'); assert.equal(flights[0].actualArrival, '13:13'); assert.equal(flights[0].estimatedArrival, null);
  assert.equal(flights[1].status, 'Cancelled'); assert.equal(flights[1].scheduledDeparture, null);
  assert.equal(flights[1].route, 'Ninian & Central'); assert.equal(updated, 'Monday at 22:00 (operator time)');
  assert.throws(() => parseOhsSchedule([['<tr><td>Only one column</td></tr>']]));
});
test('schedule requests are bounded by date/base and use the operator read endpoint', async () => {
  assert.equal(validScheduleDate('2026-02-31', start), false);
  assert.equal(validScheduleDate('2026-11-30', start), true);
  assert.equal(validScheduleDate('2027-11-30', start), false);
  assert.equal(scheduleSupported('Bristow', 'https://example.com'), false);
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  await collectSchedule('OHS', 'EGPB', '2026-11-30', (async (input, init) => {
    calls.push({ url: String(input), init }); return Response.json([[], [], 'Operator update']);
  }) as typeof fetch, start);
  assert.equal(calls[0].url, 'https://ultimate-aviation.net/wp-content/plugins/babcockflights/inc/ajax.php');
  assert.equal(calls[0].init?.method, 'POST');
  assert.equal(String(calls[0].init?.body), 'action=get_flights&fdate=2026-11-30&airport=LSI');
});
test('100 readers share one global schedule retrieval and the original retrieval time survives restart', async () => {
  const data = new Map<string, unknown>();
  const ctx = { storage: { get: async <T>(key: string) => structuredClone(data.get(key)) as T | undefined,
    put: async (key: string, value: unknown) => { data.set(key, structuredClone(value)); } },
    blockConcurrencyWhile: <T>(run: () => Promise<T>) => run() };
  let calls = 0, now = start;
  const options = { now: () => now, fetch: (async () => { calls++; await new Promise(resolve => setTimeout(resolve, 3)); return Response.json(bristow); }) as typeof fetch };
  let pool = new FlightPool(ctx, {}, options);
  const request = () => new Request('https://pool/api/schedules?operator=Bristow&base=EGPD&date=2026-11-30');
  const results = await Promise.all(Array.from({ length: 100 }, () => pool.fetch(request())));
  for (const response of results) assert.equal((await response.json()).fetchedAt, start);
  assert.equal(calls, 1); now += 60_000; pool = new FlightPool(ctx, {}, options);
  assert.equal((await (await pool.fetch(request())).json()).fetchedAt, start); assert.equal(calls, 1);
  assert.equal((await pool.fetch(new Request('https://pool/api/schedules?operator=other&base=EGPD&date=2026-11-30'))).status, 400);
});
test('the browser reuses schedule data and rejects mismatched or stale responses', async () => {
  let calls = 0;
  const fetcher = (async () => { calls++; return Response.json({ operator: 'Bristow', base: 'EGPB', date: '2026-11-30', fetchedAt: start,
    sourceUrl: 'https://www.bristowgroup.com/flight-status', flights: [], sourceUpdatedLabel: null }); }) as typeof fetch;
  const data = await Promise.all(Array.from({ length: 10 }, () => fetchOperatorSchedule('Bristow', 'EGPB', '2026-11-30', fetcher, start)));
  assert.equal(calls, 1); assert.equal(data[0].fetchedAt, start);
  await assert.rejects(fetchOperatorSchedule('Bristow', 'EGPB', '2026-12-01', fetcher, start));
  await assert.rejects(fetchOperatorSchedule('Bristow', 'EGPB', '2026-11-30', fetcher, start + 16 * 60_000));
});

const movementRow = (flight: string, route: string, status: string, published = '2nd December 08:00') =>
  `<tr><td>${flight}</td><td>${published}</td><td>${route}</td><td>${status}</td></tr>`;
const airportBoard = (departures: string, arrivals: string) =>
  `<div id="departures"><table><thead><tr><th>Flight No.</th><th>Scheduled</th><th>To</th><th>Status</th></tr></thead><tbody>${departures}</tbody></table></div>` +
  `<div id="arrivals"><table><thead><tr><th>Flight No.</th><th>Scheduled</th><th>From</th><th>Status</th></tr></thead><tbody><tr class="data-table__mobile-heading"><td>Flight No. Information</td></tr>${arrivals}</tbody></table></div>`;
const airportNow = Date.parse('2026-12-02T12:00:00Z');
test('airport movements preserve direction and scheduled times; On Time never manufactures actual events', () => {
  const rows = parseSumburghSchedule(airportBoard(
    movementRow('BHL60A', 'Glen Lyon', 'On Time') + movementRow('LM071', 'Aberdeen', 'Departed at 08:18'),
    movementRow('BHL60A', 'Glen Lyon', 'On Time', '2nd December 09:00')), '2026-12-02');
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].id, rows[1].id);
  assert.equal(rows[0].direction, 'departure'); assert.equal(rows[0].scheduledDeparture, '08:00');
  assert.equal(rows[0].actualDeparture, null); assert.equal(rows[0].estimatedArrival, null);
  assert.equal(rows[1].direction, 'arrival'); assert.equal(rows[1].scheduledArrival, '09:00');
  assert.equal(rows[1].actualArrival, null); assert.equal(rows[1].scheduledDeparture, null);
  assert.equal(rows[1].route, 'Glen Lyon → Sumburgh'); assert.equal(rows[1].status, 'On Time');
});
test('airport actual and estimated events require explicit status text in the appropriate direction', () => {
  const rows = parseSumburghSchedule(airportBoard(
    movementRow('ULR81A', 'Ninian &amp; Central', 'Departed at 08:49') + movementRow('ULR82E', '', 'Expected at 08:54'),
    movementRow('ULR81A', 'Ninian Central', 'Landed at 10:45') + movementRow('HKS38N', 'Offshore', 'Departed at 10:00')), '2026-12-02');
  assert.equal(rows.find(row => row.direction === 'departure' && row.flightNumber === 'ULR81A')?.actualDeparture, '08:49');
  assert.equal(rows.find(row => row.direction === 'departure' && row.flightNumber === 'ULR81A')?.route, 'Sumburgh → Ninian & Central');
  assert.equal(rows.find(row => row.flightNumber === 'ULR82E')?.estimatedDeparture, '08:54');
  assert.equal(rows.find(row => row.flightNumber === 'ULR82E')?.route, null);
  assert.equal(rows.find(row => row.direction === 'arrival' && row.flightNumber === 'ULR81A')?.actualArrival, '10:45');
  assert.equal(rows.find(row => row.flightNumber === 'HKS38N')?.actualArrival, null);
});
test('airport schema changes and wrong-day pages fail closed instead of becoming an empty current board', () => {
  const html = airportBoard(movementRow('BHL60A', 'Glen Lyon', 'On Time'), '');
  assert.throws(() => parseSumburghSchedule(html, '2026-12-03'));
  assert.throws(() => parseSumburghSchedule(html.replace('<th>To</th>', '<th>Unknown</th>'), '2026-12-02'));
  assert.throws(() => parseSumburghSchedule(html.replace('2nd December 08:00', 'date unknown'), '2026-12-02'));
  assert.throws(() => parseSumburghSchedule('<html>Temporarily unavailable</html>', '2026-12-02'));
});
test('current-day-only sources use the UK date and cannot fetch historical or other-base boards', async () => {
  assert.equal(ukScheduleDate(Date.parse('2026-07-01T23:30:00Z')), '2026-07-02');
  assert.equal(supportsScheduleDate('Sumburgh Airport', '2026-12-01', airportNow), false);
  assert.equal(supportsScheduleDate('NHV', '2026-12-02', airportNow), true);
  assert.equal(scheduleSupported('CHC', 'EGPD'), false);
  assert.equal(scheduleSupported('Sumburgh Airport', 'EGPD'), false);
  const forbidden = (async () => { throw new Error('must not request upstream'); }) as typeof fetch;
  await assert.rejects(collectSchedule('Sumburgh Airport', 'EGPB', '2026-12-01', forbidden, airportNow), /Unsupported/);
  await assert.rejects(collectSchedule('NHV', 'EGPB', '2026-12-02', forbidden, airportNow), /Unsupported/);
});

test('UK date keys are assembled from calendar parts, independent of a runtime locale’s date punctuation', () => {
  const Original = Intl.DateTimeFormat;
  // Both representations are valid locale output; only the part types carry the ISO date contract.
  try {
    Intl.DateTimeFormat = function (...args: ConstructorParameters<typeof Intl.DateTimeFormat>) {
      const real = new Original(...args);
      return { format: () => '12/02/2026', formatToParts: real.formatToParts.bind(real) } as Intl.DateTimeFormat;
    } as typeof Intl.DateTimeFormat;
    assert.equal(ukScheduleDate(airportNow), '2026-12-02');
    assert.equal(supportsScheduleDate('Sumburgh Airport', '2026-12-02', airportNow), true);
  } finally { Intl.DateTimeFormat = Original; }
});
test('NHV keeps its ETD and ETA estimated even when status says Landed, and filters dated rows', () => {
  const raw = { FlightNumber: 'NHZ123', Customer: 'Example', ScheduleDepartureTime: '2026-12-02T08:00:00',
    ScheduleArrivalTime: '2026-12-02T10:00:00', Status: 'Landed', Routing: [{ PlaceName: 'Aberdeen' }, { PlaceName: 'Offshore' }] };
  const rows = parseNhvSchedule([raw, { ...raw, ScheduleDepartureTime: '2026-12-01T08:00:00' }, { ...raw, Customer: 'NHV' }], '2026-12-02');
  assert.equal(rows.length, 1); assert.equal(rows[0].estimatedDeparture, '08:00'); assert.equal(rows[0].estimatedArrival, '10:00');
  assert.equal(rows[0].scheduledDeparture, null); assert.equal(rows[0].actualArrival, null); assert.equal(rows[0].actualDeparture, null);
  assert.equal(rows[0].status, 'Landed'); assert.equal(rows[0].route, 'Aberdeen / Offshore');
  assert.deepEqual(parseNhvSchedule([], '2026-12-02'), []);
  assert.throws(() => parseNhvSchedule([{ ...raw, ScheduleDepartureTime: null }], '2026-12-02'));
  assert.throws(() => parseNhvSchedule([{ ...raw, Routing: ['Aberdeen'] }], '2026-12-02'));
  assert.throws(() => parseNhvSchedule({ error: 'offline' }, '2026-12-02'));
});
test('100 airport readers share one source retrieval, with separate movements and original retrieval time', async () => {
  const storage = new Map<string, unknown>(); let calls = 0;
  const ctx = { storage: { get: async <T>(key: string) => structuredClone(storage.get(key)) as T | undefined,
    put: async (key: string, value: unknown) => { storage.set(key, structuredClone(value)); } }, blockConcurrencyWhile: <T>(run: () => Promise<T>) => run() };
  const pool = new FlightPool(ctx, {}, { now: () => airportNow, fetch: (async () => {
    calls++; return new Response(airportBoard(movementRow('BHL60A', 'Glen Lyon', 'On Time'), movementRow('BHL60A', 'Glen Lyon', 'On Time')));
  }) as typeof fetch });
  const request = () => new Request('https://pool/api/schedules?operator=Sumburgh+Airport&base=EGPB&date=2026-12-02');
  const results = await Promise.all(Array.from({ length: 100 }, () => pool.fetch(request())));
  for (const response of results) { const board = await response.json(); assert.equal(board.fetchedAt, airportNow); assert.equal(board.flights.length, 2); }
  assert.equal(calls, 1);
  const rejected = await pool.fetch(new Request('https://pool/api/schedules?operator=Sumburgh+Airport&base=EGPB&date=2026-12-01'));
  assert.equal(rejected.status, 400);
  assert.deepEqual(await rejected.json(), { error: 'Unsupported schedule date', currentDay: '2026-12-02' });
  const health = await (await pool.fetch(new Request('https://pool/health'))).json();
  assert.deepEqual(health.scheduleCalendar, { day: '2026-12-02', sources: ['Sumburgh Airport', 'Bristow', 'OHS', 'NHV'] });
});
