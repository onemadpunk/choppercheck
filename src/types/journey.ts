import type { OperatorSchedule, ScheduledFlight } from './schedules';
export type JourneyTransport = 'helicopter' | 'fixed_wing' | 'other' | 'unknown';
export interface JourneyLeg {
  id: string;
  date: string;
  transport: JourneyTransport;
  flightNumber: string;
  from: string;
  to: string;
  published?: Omit<OperatorSchedule, 'flights'> & { row: ScheduledFlight };
}
