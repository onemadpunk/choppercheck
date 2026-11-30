import test from 'node:test';
import assert from 'node:assert/strict';
import { collectSchedule, parseBristowSchedule, parseOhsSchedule, scheduleSupported, validScheduleDate } from '../relay/src/schedules';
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
