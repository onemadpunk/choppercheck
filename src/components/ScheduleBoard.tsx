import React, { useEffect, useState } from 'react';
import type { InstallationOrAirport } from '../types/radar';
import { supportsScheduleDate, ukScheduleDate, type OperatorSchedule, type ScheduleSource } from '../types/schedules';
import { fetchOperatorSchedule, OPERATOR_BOARDS, supportsSchedule } from '../services/scheduleService';
import { startVisiblePolling } from '../utils/visiblePolling';
import { useJourneyPlan } from '../hooks/JourneyPlan';
import { makePublishedLeg, publishedLegId, MAX_JOURNEY_LEGS } from '../utils/journey';

const clock = (timestamp: number) => new Date(timestamp).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
export function ScheduleBoard({ base, bases, onOpenJourney }: { base: InstallationOrAirport; bases: InstallationOrAirport[]; onOpenJourney?:()=>void }) {
  const journey=useJourneyPlan();
  const [saveError,setSaveError]=useState('');
  const [baseCode, setBaseCode] = useState(base.code);
  const [date, setDate] = useState(ukScheduleDate());
  const [filter, setFilter] = useState<'all' | ScheduleSource>('all');
  const [query, setQuery] = useState('');
  const [movement, setMovement] = useState<'all' | 'departure' | 'arrival'>('all');
  const [boards, setBoards] = useState<Partial<Record<ScheduleSource, { data?: OperatorSchedule; failed?: boolean; loading?: boolean }>>>({});
  useEffect(() => { setBaseCode(base.code); setFilter('all'); setMovement('all'); }, [base.code]);
  useEffect(() => {
    setBoards({});
    let stopped = false;
    const stop = startVisiblePolling(async signal => {
      const operators = OPERATOR_BOARDS.map(board => board.operator).filter(operator => supportsSchedule(operator, baseCode) && supportsScheduleDate(operator, date));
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
  const dateAt = (offset: number) => ukScheduleDate(Date.now() + offset * 86400_000);
  const sources = OPERATOR_BOARDS.filter(board => board.operator !== 'Sumburgh Airport' || baseCode === 'EGPB');
  const search = query.trim().toLowerCase();
  const matches = (row: OperatorSchedule['flights'][number]) =>
    (!search || `${row.flightNumber} ${row.route ?? ''} ${row.status ?? ''} ${row.notes ?? ''}`.toLowerCase().includes(search)) &&
    (movement === 'all' || row.direction === movement);
  return <section aria-label="Operator departures" className="space-y-4">
    <div>
      <h2 className="text-xl font-bold text-white">Departures &amp; returns</h2>
      <p className="mt-1 text-sm text-slate-400">Published airport and operator boards. Aircraft positions are shown separately.</p>
    </div>
    <div className="grid grid-cols-2 gap-3">
      <label className="text-xs text-slate-400">Shore base
        <select aria-label="Schedule shore base" value={baseCode} onChange={event => { setBaseCode(event.target.value); setFilter('all'); setMovement('all'); }} className="mt-1 w-full min-h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-base text-white">
          {[...new Map([base, ...bases].map(item => [item.code, item])).values()].map(item => <option key={item.code} value={item.code}>{item.shortName}</option>)}
        </select>
      </label>
      <label className="text-xs text-slate-400">Date
        <input aria-label="Schedule date" type="date" value={date} min={dateAt(-2)} max={dateAt(2)} onChange={event => { if (event.target.value) setDate(event.target.value); }} className="mt-1 w-full min-h-11 rounded-xl border border-slate-700 bg-slate-900 px-3 text-base text-white" />
      </label>
    </div>
    <div className="flex flex-wrap gap-2" aria-label="Schedule sources">
      {(['all', ...sources.map(source => source.operator)] as const).map(operator => <button key={operator} aria-pressed={filter === operator} onClick={() => { setFilter(operator); if (operator !== 'Sumburgh Airport') setMovement('all'); }} className={`min-h-10 rounded-full px-4 text-sm font-semibold cursor-pointer ${filter === operator ? 'bg-cyan-400 text-slate-950' : 'bg-slate-800 text-slate-300'}`}>{operator === 'all' ? 'All sources' : operator}</button>)}
    </div>
    <label className="block text-xs text-slate-400">Find a published flight or destination
      <input type="search" aria-label="Find a published flight or destination" value={query} onChange={event => setQuery(event.target.value)} placeholder="Flight number or destination" className="mt-1 min-h-11 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 text-base text-white" />
    </label>
    {baseCode === 'EGPB' && <div className="flex flex-wrap gap-2" aria-label="Airport movements">
      {(['all', 'departure', 'arrival'] as const).map(value => <button key={value} aria-pressed={movement === value} onClick={() => { setMovement(value); if (value !== 'all') setFilter('Sumburgh Airport'); }} className={`min-h-10 rounded-full px-4 text-sm cursor-pointer ${movement === value ? 'bg-slate-600 text-white' : 'bg-slate-800 text-slate-300'}`}>{value === 'all' ? 'All movements' : value === 'departure' ? 'Airport departures' : 'Airport arrivals'}</button>)}
    </div>}
    <p className="rounded-xl border border-slate-700/70 bg-slate-900/60 p-3 text-xs leading-relaxed text-slate-300">Times as published · retrieval time UTC. Sources may disagree or list the same flight. “On Time” does not confirm departure or landing. Save an entry to My journey to look for a callsign match; the flown leg stays unconfirmed. Follow your employer’s check-in time.</p>
    {saveError&&<p role="alert" className="text-xs text-amber-200">{saveError}</p>}
    {sources.filter(source => filter === 'all' || filter === source.operator).map(source => {
      const operator = source.operator;
      const entry = boards[operator], board = entry?.data;
      const supported = supportsSchedule(operator, baseCode);
      const dateSupported = supportsScheduleDate(operator, date);
      const saved = Boolean(board && (entry?.failed || Date.now() - board.fetchedAt > 180_000));
      const usable = supported && dateSupported && board && board.base === baseCode && board.date === date && Date.now() - board.fetchedAt <= 15 * 60_000;
      const rows = usable ? board.flights.filter(matches) : [];
      return <article key={operator} className="overflow-hidden rounded-2xl border border-slate-700/70 bg-slate-900/70">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div><h3 className="font-semibold text-white">{operator}</h3><p className={`mt-0.5 text-xs ${entry?.failed ? 'text-amber-300' : 'text-slate-400'}`} role="status">
            {!supported ? operator === 'CHC' ? 'CHC board is not imported · use the official source' : 'Use the official board for this base' : !dateSupported ? 'Current-day board only · no board imported for this date' : usable ? `${saved ? 'Saved board' : 'Retrieved'} · ${clock(board.fetchedAt)}${entry?.failed ? ' · update unavailable' : ''}` : entry?.failed ? 'Board unavailable · try the official source' : 'Loading published board…'}
          </p></div>
          <a href={source.url} target="_blank" rel="noopener noreferrer" className="py-2 text-xs font-semibold text-cyan-300 underline underline-offset-4">Official board ↗</a>
        </header>
        {usable && <>
          <p className="px-4 pt-3 text-[11px] text-slate-400">{board.date} · {operator === 'Sumburgh Airport' ? 'Recognised offshore helicopter movements only. Departures and arrivals are listed separately.' : source.currentOnly ? 'Current board, filtered by the source’s published departure date.' : 'Operator’s published board.'}</p>
          {board.sourceUpdatedLabel && <p className="px-4 pt-2 text-[11px] text-slate-400">Source update: {board.sourceUpdatedLabel}</p>}
          {rows.length === 0 ? <p className="p-4 text-sm text-slate-400">{board.flights.length ? 'No published entries match these filters.' : 'No helicopter entries returned by this source. This does not confirm that no flights are operating.'}</p> : <ul className="divide-y divide-slate-800">
            {rows.map(row => <li key={row.id} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="font-mono text-sm font-bold text-white">{row.flightNumber}</p><p className="mt-1 break-words text-sm text-slate-300">{row.route ?? 'Route not published'}</p></div>
                <span className="max-w-[45%] shrink-0 rounded-xl bg-slate-800 px-2.5 py-1 text-[11px] text-slate-200">{row.status ?? 'Status not published'}</span></div>
              {row.direction && <p className="text-xs font-semibold text-cyan-300">{row.direction === 'arrival' ? 'Arrival at Sumburgh' : 'Departure from Sumburgh'}</p>}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                {([
                  ...(row.direction !== 'arrival' ? [['Scheduled departure', row.scheduledDeparture], ['Estimated departure', row.estimatedDeparture], ['Actual departure', row.actualDeparture]] : []),
                  ...(row.direction !== 'departure' ? [['Scheduled arrival', row.scheduledArrival], ['Estimated arrival', row.estimatedArrival], ['Actual arrival', row.actualArrival]] : []),
                ] as Array<[string, string | null | undefined]>).filter(([label, value]) => value || (row.direction ? label.startsWith('Scheduled') || label.startsWith('Actual') : label !== 'Scheduled arrival' && label !== 'Estimated departure')).map(([label, value]) => <div key={label}><dt className="text-slate-500">{label}</dt><dd className="mt-0.5 font-mono text-slate-200">{value ?? '—'}</dd></div>)}
              </dl>
              {row.notes && <p className="text-xs text-amber-200">{row.notes}</p>}
              <button aria-label={journey.legs.some(leg=>leg.id===publishedLegId(board,row))?`View saved ${operator} ${row.flightNumber} in my journey`:`Save ${operator} ${row.flightNumber} to my journey`} onClick={()=>{
                const selected=journey.legs.some(leg=>leg.id===publishedLegId(board,row));
                if(selected){onOpenJourney?.();return;}
                if(!journey.add(makePublishedLeg(board,row))){setSaveError(`Unable to save this entry. Your journey can hold up to ${MAX_JOURNEY_LEGS} legs.`);return;}
                setSaveError('');onOpenJourney?.();
              }} className="min-h-11 rounded-lg border border-cyan-900/70 px-3 text-xs font-semibold text-cyan-300">
                {journey.legs.some(leg=>leg.id===publishedLegId(board,row))?'Saved · View journey →':'Save to my journey →'}
              </button>
            </li>)}
          </ul>}
        </>}
      </article>;
    })}
    {baseCode === 'EGPD' && <a href="https://www.aberdeenairport.com/flight-information/offshore-working/" target="_blank" rel="noopener noreferrer" className="inline-block py-2 text-sm text-cyan-300 underline underline-offset-4">Aberdeen Airport’s offshore operator directory ↗</a>}
  </section>;
}
