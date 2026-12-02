export type ScheduleOperator = 'Bristow' | 'OHS' | 'NHV' | 'CHC';
export type ScheduleSource = ScheduleOperator | 'Sumburgh Airport';

export const SCHEDULE_BOARDS = [
  { operator: 'Sumburgh Airport', url: 'https://www.hial.co.uk/sumburgh-airport', bases: ['EGPB'], currentOnly: true },
  { operator: 'Bristow', url: 'https://www.bristowgroup.com/flight-status', bases: ['EGPD', 'EGPB', 'EGSH', 'ENBR', 'ENZV', 'ENFL', 'ENHF', 'ENSS'], currentOnly: false },
  { operator: 'OHS', url: 'https://ultimate-aviation.net/flight-times/', bases: ['EGPD', 'EGPB'], currentOnly: false },
  { operator: 'CHC', url: 'https://aims-scheduler.chc.ca/FlightDisplay.aspx', bases: [], currentOnly: false },
  { operator: 'NHV', url: 'https://flights.nhv.be/', bases: ['EGPD'], currentOnly: true },
] as const;

export function supportsSchedule(source: string, base: string) {
  return SCHEDULE_BOARDS.some(board => board.operator === source && (board.bases as readonly string[]).includes(base));
}
export function ukScheduleDate(now = Date.now()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
export function supportsScheduleDate(source: string, date: string, now = Date.now()) {
  const board = SCHEDULE_BOARDS.find(board => board.operator === source);
  return Boolean(board && (!board.currentOnly || date === ukScheduleDate(now)));
}
export interface ScheduledFlight {
  id: string;
  flightNumber: string;
  route: string | null;
  scheduledDeparture: string | null;
  actualDeparture: string | null;
  estimatedArrival: string | null;
  actualArrival: string | null;
  /** Airport arrivals and departures are separate movements, not a guessed round trip. */
  direction?: 'departure' | 'arrival';
  scheduledArrival?: string | null;
  estimatedDeparture?: string | null;
  status: string | null;
  notes: string | null;
}
export interface OperatorSchedule {
  operator: ScheduleSource;
  base: string;
  date: string;
  fetchedAt: number;
  sourceUpdatedLabel: string | null;
  sourceUrl: string;
  flights: ScheduledFlight[];
}
