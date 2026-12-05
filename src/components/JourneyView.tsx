import React, { useEffect, useMemo, useState } from 'react';
import type { AircraftTarget, InstallationOrAirport } from '../types/radar';
import type { JourneyLeg, JourneyTransport } from '../types/journey';
import { ukScheduleDate, supportsScheduleDate, type OperatorSchedule } from '../types/schedules';
import { fetchOperatorSchedule } from '../services/scheduleService';
import { startVisiblePolling } from '../utils/visiblePolling';
import { boardKey, currentJourneyRow, journeyPositionMatch, MAX_JOURNEY_LEGS, readableJourneyRoute, validJourneyLeg } from '../utils/journey';
import { useJourneyPlan } from '../hooks/JourneyPlan';
import { reportAge } from '../utils/aircraftMemory';
import { isRotaryAircraft } from '../utils/dataQuality';
import { AIRCRAFT_TYPE_NAMES } from '../data/aircraftDecoder';
import { INSTALLATIONS_AND_AIRPORTS } from '../data/installationsAndAirports';

const clock=(value:number)=>new Date(value).toLocaleTimeString('en-GB',{timeZone:'UTC',hour:'2-digit',minute:'2-digit'})+' UTC';
const transportName={helicopter:'Helicopter',fixed_wing:'Fixed wing',other:'Connection',unknown:'Published flight'};
function ManualLegForm({initial,onClose}:{initial?:JourneyLeg;onClose:()=>void}) {
  const {add,update}=useJourneyPlan();
  const [date,setDate]=useState(initial?.date??ukScheduleDate()),[transport,setTransport]=useState<JourneyTransport>(initial?.transport??'fixed_wing');
  const [flight,setFlight]=useState(initial?.flightNumber??''),[from,setFrom]=useState(initial?.from??''),[to,setTo]=useState(initial?.to??'');
  const [error,setError]=useState('');
  const field='mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 text-base text-white';
  return <form aria-label={initial?'Edit journey connection':'Add journey connection'} className="space-y-3 rounded-xl border border-slate-700 bg-slate-900/70 p-3" onSubmit={event=>{
    event.preventDefault();
    const leg:JourneyLeg={id:initial?.id??crypto.randomUUID(),date,transport,flightNumber:flight.trim().toUpperCase(),from:from.trim(),to:to.trim()};
    if(!validJourneyLeg(leg)){setError('Enter a valid date and a flight identifier, or both route stops.');return;}
    if(initial)update(leg);else if(!add(leg)){setError('The journey is full. Remove a leg before adding another.');return;}
    onClose();
  }}>
    <p className="text-sm font-semibold text-white">{initial?'Edit your connection':'Add your connection'}</p>
    <p className="text-xs text-slate-400">Your entry; no schedule or connection is confirmed. Use an exact callsign to look for a position.</p>
    <div className="grid min-w-0 grid-cols-2 gap-3">
      <label className="min-w-0 text-xs text-slate-400">Transport<select className={field} value={transport} onChange={e=>setTransport(e.target.value as JourneyTransport)}><option value="fixed_wing">Fixed wing</option><option value="helicopter">Helicopter</option><option value="other">Other connection</option></select></label>
      <label className="min-w-0 text-xs text-slate-400">Flight date<input className={field} type="date" required value={date} onChange={e=>setDate(e.target.value)}/></label>
      <label className="col-span-2 text-xs text-slate-400">Flight number or callsign (optional)<input className={field} maxLength={32} value={flight} onChange={e=>setFlight(e.target.value)} placeholder="As shown on your flight details"/></label>
      <label className="min-w-0 text-xs text-slate-400">From<input className={field} maxLength={100} value={from} onChange={e=>setFrom(e.target.value)} placeholder="e.g. Aberdeen"/></label>
      <label className="min-w-0 text-xs text-slate-400">To<input className={field} maxLength={100} value={to} onChange={e=>setTo(e.target.value)} placeholder="e.g. Sumburgh"/></label>
    </div>
    {error&&<p role="alert" className="text-xs text-amber-200">{error}</p>}
    <div className="flex gap-2"><button className="min-h-11 rounded-lg bg-cyan-400 px-4 text-sm font-semibold text-slate-950" type="submit">{initial?'Save changes':'Add connection'}</button><button type="button" onClick={onClose} className="min-h-11 px-3 text-sm text-slate-300">Cancel</button></div>
  </form>;
}

export function JourneyView({reports,facility,onSelectFlight,onBrowseBoards,onOpenWeather}:{reports:AircraftTarget[];facility:InstallationOrAirport;
  onSelectFlight:(flight:AircraftTarget)=>void;onBrowseBoards:()=>void;onOpenWeather?:()=>void}) {
  const {legs,remove,move}=useJourneyPlan();
  const [editing,setEditing]=useState<JourneyLeg|'new'|null>(null);
  const [boards,setBoards]=useState<Record<string,OperatorSchedule>>({}),[failed,setFailed]=useState<Set<string>>(new Set());
  const today=ukScheduleDate();
  const groups=useMemo(()=>[...new Map(legs.flatMap(leg=>leg.published?[leg.published]:[])
    .filter(source=>supportsScheduleDate(source.operator,source.date)&&Math.abs(Date.parse(source.date)-Date.parse(today))<=2*86400_000)
    .map(source=>[boardKey(source),source])).values()].sort((a,b)=>boardKey(a).localeCompare(boardKey(b))),[legs,today]);
  const keys=groups.map(boardKey).join('|');
  useEffect(()=>{
    let stopped=false;setBoards({});setFailed(new Set());
    if(!keys)return;
    const stop=startVisiblePolling(async signal=>{
      const results=await Promise.allSettled(groups.map(source=>fetchOperatorSchedule(source.operator,source.base,source.date)));
      if(stopped||signal.aborted)return;
      setFailed(new Set(results.flatMap((result,index)=>result.status==='rejected'?[boardKey(groups[index])]:[])));
      setBoards(previous=>({...previous,...Object.fromEntries(results.flatMap((result,index)=>result.status==='fulfilled'?[[boardKey(groups[index]),result.value]]:[]))}));
    },120_000);
    return()=>{stopped=true;stop();};
  },[keys,today]);
  return <section aria-label="My journey" className="space-y-4">
    <div><h2 className="text-xl font-bold text-white">My journey</h2><p className="mt-1 text-sm leading-relaxed text-slate-400">Keep each flight together, in your chosen order. Saved on this browser; connections are not inferred.</p></div>
    {!legs.length&&<div className="rounded-xl border border-slate-700 bg-slate-900/60 p-4 text-sm leading-relaxed text-slate-300">Save a published helicopter flight below. If you travel via Sumburgh, add your fixed-wing connection as a separate leg. A direct helicopter journey needs just one leg.</div>}
    <div className="flex flex-wrap gap-2"><button onClick={onBrowseBoards} className="min-h-11 rounded-lg bg-cyan-400 px-4 text-sm font-semibold text-slate-950">Find a published flight</button>
      <button disabled={legs.length>=MAX_JOURNEY_LEGS} onClick={()=>setEditing('new')} className="min-h-11 rounded-lg border border-slate-700 px-3 text-sm text-slate-200 disabled:opacity-40">Add a connection</button></div>
    {editing&&<ManualLegForm key={editing==='new'?'new':editing.id} initial={editing==='new'?undefined:editing} onClose={()=>setEditing(null)}/>}
    <ol aria-label="Saved journey legs" className="space-y-3">
      {legs.map((leg,index)=>{
        const now=Date.now(),board=leg.published?boards[boardKey(leg.published)]:undefined,current=currentJourneyRow(leg,board,now);
        const saved=leg.published?.row,currentBoard=Boolean(current.row&&board),row=current.row??(leg.published&&leg.published.fetchedAt<=now+30_000&&now-leg.published.fetchedAt<=15*60_000? saved:undefined);
        const matches=journeyPositionMatch(leg,reports,board,now),position=matches.length===1?matches[0]:undefined;
        const stale=position&&now-position.observedAt!>45_000;
        const publishedRoute=current.row?.route??saved?.route??null;
        const route=leg.published?readableJourneyRoute(publishedRoute,INSTALLATIONS_AND_AIRPORTS):[leg.from||'From not entered',leg.to||'To not entered'].join(' → ');
        const inactive=Boolean(current.row&&(current.row.actualArrival||/cancel|arrived|landed|complete/i.test(current.row.status??'')));
        const statusColor=/cancel/i.test(row?.status??'')?'text-rose-300':/delay|hold/i.test(row?.status??'')?'text-amber-200':'text-slate-200';
        return <li key={leg.id} className="overflow-hidden rounded-xl border border-slate-700/70 bg-slate-900/60">
          <div className="p-4 space-y-2">
            <div className="flex items-start gap-3"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-800 text-xs font-bold text-cyan-300">{index+1}</span>
              <div className="min-w-0 flex-1"><p className="text-xs text-slate-400">{transportName[leg.transport]} · {leg.date}</p><h3 className="mt-1 break-words font-mono font-bold text-white">{leg.flightNumber||'Your connection'}</h3><p className="mt-1 break-words text-sm text-slate-200">{route}</p></div></div>
            {leg.published?<>
              <p className={`text-sm font-semibold ${statusColor}`}>{row?.status?`${currentBoard?'':'Saved status: '}${row.status}`:'Current status unavailable'}</p>
              <p className="text-xs text-slate-400">{currentBoard?'Published by': 'Saved reference from'} <a className="text-cyan-300 underline" href={leg.published.sourceUrl} target="_blank" rel="noopener noreferrer">{leg.published.operator} ↗</a>{currentBoard?` · checked ${clock(board!.fetchedAt)}`:''}{failed.has(boardKey(leg.published))?' · latest update unavailable':''}</p>
              {current.reason&&<p className="text-xs text-amber-200">{current.reason}</p>}
              {row&&<dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">{([
                ['Scheduled departure',row.scheduledDeparture],['Estimated departure',row.estimatedDeparture],['Actual departure',row.actualDeparture],
                ['Scheduled arrival',row.scheduledArrival],['Estimated arrival',row.estimatedArrival],['Actual arrival',row.actualArrival],
              ] as const).filter(([,value])=>value).map(([label,value])=><div key={label}><dt className="text-slate-500">{label}</dt><dd className="mt-0.5 font-mono text-slate-200">{value}</dd></div>)}</dl>}
              {row?.notes&&<p className="break-words text-xs text-amber-200">{row.notes}</p>}
            </>:<p className="text-xs text-slate-400">Your entry · published times and status are not supplied for this connection.</p>}
            {leg.date!==today?<p className="text-xs text-slate-400">{leg.date<today?'Past saved leg':'Future saved leg'} · no current aircraft association.</p>:inactive?
              <p className="text-xs text-slate-400">The board marks this flight { /cancel/i.test(current.row?.status??'')?'cancelled':'complete'}; current aircraft matching is paused.</p>:
              position?<div className="rounded-lg border border-slate-700 bg-slate-950/50 p-3 text-xs text-slate-300"><p className="font-semibold">{position.onGround?stale?'Last reported on ground':'Reported on ground':stale?'Last seen aircraft report':'Aircraft report with matching callsign'}</p>
                <p className="mt-1">{position.callsign} · {position.registration} · {position.typeCode} · {isRotaryAircraft(position)?'Helicopter':AIRCRAFT_TYPE_NAMES[position.typeCode]?'Fixed wing':'Type not established'} · report {reportAge(position.observedAt)}</p><p className="mt-1 text-slate-400">{position.onGround?'Ground status does not confirm departure or passenger collection.':'The callsign matches; the current flown leg is unconfirmed.'}</p>
                <button onClick={()=>onSelectFlight(position)} className="mt-1 min-h-11 py-2 font-semibold text-cyan-300">View aircraft report →</button></div>:
              <p className="text-xs text-slate-400">{matches.length>1?'More than one loaded aircraft has this identifier; no aircraft selected.':leg.flightNumber?'No matching aircraft report in this map’s coverage.':'Add a callsign if you want to look for an aircraft report.'}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-1 border-t border-slate-800 px-2 py-1 text-xs text-slate-400">
            <button disabled={!index} aria-label={`Move leg ${index+1} earlier`} onClick={()=>move(leg.id,-1)} className="min-h-11 px-3 disabled:opacity-30">↑ Earlier</button>
            <button disabled={index===legs.length-1} aria-label={`Move leg ${index+1} later`} onClick={()=>move(leg.id,1)} className="min-h-11 px-3 disabled:opacity-30">↓ Later</button>
            {!leg.published&&<button onClick={()=>setEditing(leg)} aria-label={`Edit leg ${index+1}`} className="min-h-11 px-3 text-cyan-300">Edit</button>}
            <button aria-label={`Remove leg ${index+1}`} onClick={()=>remove(leg.id)} className="ml-auto min-h-11 px-3">Remove</button>
          </div>
        </li>;
      })}
    </ol>
    {legs.length>=MAX_JOURNEY_LEGS&&<p className="text-xs text-slate-400">Up to {MAX_JOURNEY_LEGS} saved legs. Remove one to add another.</p>}
    {onOpenWeather&&<button onClick={onOpenWeather} className="min-h-11 text-sm font-semibold text-cyan-300">Weather for selected location: {facility.shortName} →</button>}
    <p className="text-xs leading-relaxed text-slate-500">Times stay as published by each source. Follow your employer’s check-in instructions. A saved itinerary does not confirm a through connection or a flight-to-rig assignment.</p>
  </section>;
}
