import React, { useEffect, useState } from 'react';
import type { InstallationOrAirport } from '../types/radar';
import type { OperatorSchedule, ScheduleOperator } from '../types/schedules';
import { fetchOperatorSchedule, OPERATOR_BOARDS, supportsSchedule } from '../services/scheduleService';
import { startVisiblePolling } from '../utils/visiblePolling';

const clock = (timestamp: number) => new Date(timestamp).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
export function ScheduleBoard({ base, bases }: { base: InstallationOrAirport; bases: InstallationOrAirport[] }) {
  const [baseCode, setBaseCode] = useState(base.code);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [filter, setFilter] = useState<'all' | ScheduleOperator>('all');
  const [boards, setBoards] = useState<Partial<Record<ScheduleOperator, { data?: OperatorSchedule; failed?: boolean; loading?: boolean }>>>({});
  useEffect(() => { setBaseCode(base.code); }, [base.code]);
  useEffect(() => {
    setBoards({});
    let stopped = false;
    const stop = startVisiblePolling(async signal => {
      const operators = (['Bristow', 'OHS'] as ScheduleOperator[]).filter(operator => supportsSchedule(operator, baseCode));
      setBoards(previous => Object.fromEntries(operators.map(operator => [operator, { ...previous[operator], loading: true }])));
      await Promise.all(operators.map(async operator => {
        try {
          const data = await fetchOperatorSchedule(operator, baseCode, date);
          if (!stopped && !signal.aborted) setBoards(previous => ({ ...previous, [operator]: { data } }));
        } catch {
          if (!stopped && !signal.aborted) setBoards(previous => ({ ...previous, [operator]: { data: previous[operator]?.data, failed: true } }));
        }
      }));
    }, 120_000);
    return () => { stopped = true; stop(); };
  }, [baseCode, date]);
  const dateAt = (offset: number) => new Date(Date.now() + offset * 86400_000).toISOString().slice(0, 10);
  return <section aria-label="Operator departures" className="space-y-4">
    <div>
      <h2 className="text-xl font-bold text-white">Departures &amp; returns</h2>
      <p className="mt-1 text-sm text-slate-400">Operator schedules. Aircraft positions are shown separately.</p>
    </div>
    <div className="grid grid-cols-2 gap-3">
      <label className="text-xs text-slate-400">Shore base
        <select aria-label="Schedule shore base" value={baseCode} onChange={event => setBaseCode(event.target.value)} className="mt-1 w-full min-h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-base text-white">
          {[...new Map([base, ...bases].map(item => [item.code, item])).values()].map(item => <option key={item.code} value={item.code}>{item.shortName}</option>)}
        </select>
      </label>
      <label className="text-xs text-slate-400">Date
        <input aria-label="Schedule date" type="date" value={date} min={dateAt(-2)} max={dateAt(2)} onChange={event => { if (event.target.value) setDate(event.target.value); }} className="mt-1 w-full min-h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-base text-white" />
      </label>
    </div>
    <div className="flex gap-2" aria-label="Schedule operators">
      {(['all','Bristow','OHS'] as const).map(operator => <button key={operator} aria-pressed={filter === operator} onClick={() => setFilter(operator)} className={`min-h-10 rounded-full px-4 text-sm font-semibold cursor-pointer ${filter === operator ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>{operator === 'all' ? 'All' : operator}</button>)}
    </div>
    <p className="rounded-xl border border-slate-700/70 bg-slate-900/60 p-3 text-xs leading-relaxed text-slate-300">Check in at the time your employer gives you. Times below are as published by the operator; the retrieval time is shown in UTC.</p>
    {(['Bristow','OHS'] as ScheduleOperator[]).filter(operator => filter === 'all' || filter === operator).map(operator => {
      const entry = boards[operator], board = entry?.data;
      const supported = supportsSchedule(operator, baseCode);
      const saved = Boolean(board && (entry?.failed || Date.now() - board.fetchedAt > 180_000));
      const usable = board && Date.now() - board.fetchedAt <= 15 * 60_000;
      const url = OPERATOR_BOARDS.find(source => source.operator === operator)!.url;
      return <article key={operator} className="overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900/70">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div><h3 className="font-semibold text-white">{operator}</h3><p className={`mt-0.5 text-xs ${entry?.failed ? 'text-amber-300' : 'text-slate-400'}`} role="status">
            {!supported ? 'Use the official board for this base' : usable ? `${saved ? 'Saved board' : 'Retrieved'} · ${clock(board.fetchedAt)}${entry?.failed ? ' · update unavailable' : ''}` : entry?.failed ? 'Board unavailable · try the official source' : 'Loading operator board…'}
          </p></div>
          <a href={url} target="_blank" rel="noopener noreferrer" className="py-2 text-xs font-semibold text-cyan-300 underline underline-offset-4">Official board ↗</a>
        </header>
        {usable && <>
          {board.sourceUpdatedLabel && <p className="px-4 pt-3 text-[11px] text-slate-400">Operator update: {board.sourceUpdatedLabel}</p>}
          {board.flights.length === 0 ? <p className="p-4 text-sm text-slate-400">No flights listed for this base and date.</p> : <ul className="divide-y divide-slate-800">
            {board.flights.map(row => <li key={row.id} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-mono text-sm font-bold text-white">{row.flightNumber}</p><p className="mt-1 break-words text-sm text-slate-300">{row.route ?? 'Route not published'}</p></div>
                <span className="shrink-0 rounded-full bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200">{row.status ?? 'Status not published'}</span></div>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                <div><dt className="text-slate-500">Scheduled departure</dt><dd className="mt-0.5 font-mono text-slate-200">{row.scheduledDeparture ?? '—'}</dd></div>
                <div><dt className="text-slate-500">Actual departure</dt><dd className="mt-0.5 font-mono text-slate-200">{row.actualDeparture ?? '—'}</dd></div>
                <div><dt className="text-slate-500">Estimated arrival</dt><dd className="mt-0.5 font-mono text-slate-200">{row.estimatedArrival ?? '—'}</dd></div>
                <div><dt className="text-slate-500">Actual arrival</dt><dd className="mt-0.5 font-mono text-slate-200">{row.actualArrival ?? '—'}</dd></div>
              </dl>
              {row.notes && <p className="text-xs text-amber-200">{row.notes}</p>}
            </li>)}
          </ul>}
        </>}
      </article>;
    })}
    <div className="flex flex-wrap gap-4 py-1 text-sm text-cyan-300">
      {OPERATOR_BOARDS.filter(source => source.operator === 'CHC' || source.operator === 'NHV').map(source => <a key={source.operator} href={source.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{source.operator} official board ↗</a>)}
    </div>
  </section>;
}
