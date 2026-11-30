export type ScheduleOperator = 'Bristow' | 'OHS' | 'NHV';
export interface ScheduledFlight {
  id: string;
  flightNumber: string;
  route: string | null;
  scheduledDeparture: string | null;
  actualDeparture: string | null;
  estimatedArrival: string | null;
  actualArrival: string | null;
  status: string | null;
  notes: string | null;
}
export interface OperatorSchedule {
  operator: ScheduleOperator;
  base: string;
  date: string;
  fetchedAt: number;
  sourceUpdatedLabel: string | null;
  sourceUrl: string;
  flights: ScheduledFlight[];
}
