import { FLIGHT_API_ORIGIN } from './apiOrigin';
import type { OperatorSchedule, ScheduleOperator } from '../types/schedules';
export const OPERATOR_BOARDS = [
  { operator: 'Bristow', url: 'https://www.bristowgroup.com/flight-status' },
  { operator: 'OHS', url: 'https://ultimate-aviation.net/flight-times/' },
  { operator: 'CHC', url: 'https://aims-scheduler.chc.ca/FlightDisplay.aspx' },
  { operator: 'NHV', url: 'https://flights.nhv.be/' },
] as const;
export const supportsSchedule = (operator: string, base: string) => operator === 'Bristow'
  ? ['EGPD','EGPB','EGSH','ENBR','ENZV','ENFL','ENHF','ENSS'].includes(base)
  : operator === 'OHS' && ['EGPD','EGPB'].includes(base);
const memory = new Map<string, OperatorSchedule>();
const pending = new Map<string, Promise<OperatorSchedule>>();
export function fetchOperatorSchedule(operator: ScheduleOperator, base: string, date: string,
  fetcher: typeof fetch = fetch, now = Date.now()): Promise<OperatorSchedule> {
  const key = new URLSearchParams({ operator, base, date }).toString();
  const hit = memory.get(key);
  if (hit && now - hit.fetchedAt >= 0 && now - hit.fetchedAt < 120_000) return Promise.resolve(hit);
  const inFlight = pending.get(key);
  if (inFlight) return inFlight;
  const request = (async () => {
    const response = await fetcher(FLIGHT_API_ORIGIN + '/api/schedules?' + key, { signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error('Operator board unavailable');
    const data: OperatorSchedule = await response.json();
    if (data.operator !== operator || data.base !== base || data.date !== date ||
      !Number.isFinite(data.fetchedAt) || data.fetchedAt > now + 30_000 || now - data.fetchedAt > 15 * 60_000 ||
      data.sourceUrl !== OPERATOR_BOARDS.find(board => board.operator === operator)?.url ||
      !Array.isArray(data.flights) || data.flights.length > 500 || data.flights.some(row => !row || typeof row.id !== 'string' || typeof row.flightNumber !== 'string' ||
        ['route','scheduledDeparture','actualDeparture','estimatedArrival','actualArrival','status','notes'].some(field => {
          const value = row[field as keyof typeof row]; return value !== null && typeof value !== 'string';
        })))
      throw new Error('Invalid operator board response');
    memory.set(key, data);
    if (memory.size > 30) memory.delete(memory.keys().next().value as string);
    return data;
  })();
  pending.set(key, request);
  void request.finally(() => pending.delete(key)).catch(() => {});
  return request;
}
