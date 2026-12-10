import { matchesAircraftCategory } from '../utils/dataQuality';
import React, { useEffect, useMemo, useState } from 'react';
import {
  AircraftTarget,
  HelicopterOperator,
  InstallationOrAirport,
  TrafficCategory,
} from '../types/radar';
import { reported, positionLabel } from '../utils/dataQuality';
import { OperatorStatusLinks } from './OperatorStatusLinks';
import { ArrowRight, Pin, Search, ShieldAlert, Undo2 } from 'lucide-react';
import { getRecentTurnbacks } from '../services/radarService';
import { describeTurnback } from '../utils/turnbackDetection';
import { GroundReports } from './GroundReports';
import { ScheduleBoard } from './ScheduleBoard';
import { JourneyView } from './JourneyView';
import { useJourneyPlan } from '../hooks/JourneyPlan';
import { OffshoreCheckStatus } from './OffshoreCheckStatus';
import type { OffshoreCheck } from '../types/coverage';

const hhmm = (t: number) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

interface CrewAndFlightBoardProps {
  initialFlightSection?: 'positions'|'schedule'|'journey';
  flights: AircraftTarget[];
  feedState?: 'loading' | 'available' | 'partial' | 'unavailable';
  offshoreChecks?: OffshoreCheck[];
  groundReports?: AircraftTarget[];
  lastSeenFlights?: AircraftTarget[];
  onOpenWeather?:()=>void;
  activeFacility: InstallationOrAirport;
  shoreBase: InstallationOrAirport;
  shoreBases: InstallationOrAirport[];
  selectedFlight: AircraftTarget | null;
  onSelectFlight: (flight: AircraftTarget) => void;
  pinnedFlightHex: string | null;
  onTogglePin: (hex: string) => void;
  categoryFilter: 'all' | TrafficCategory | 'active_facility';
  onChangeCategoryFilter: (cat: 'all' | TrafficCategory | 'active_facility') => void;
  heliOpFilter: 'all' | HelicopterOperator;
  onChangeHeliOpFilter: (op: 'all' | HelicopterOperator) => void;
}

export const CrewAndFlightBoard: React.FC<CrewAndFlightBoardProps> = ({
  initialFlightSection = 'positions',
  flights,
  feedState,
  offshoreChecks,
  groundReports = [],
  lastSeenFlights = [],
  onOpenWeather,
  activeFacility,
  shoreBase,
  shoreBases,
  selectedFlight,
  onSelectFlight,
  pinnedFlightHex,
  onTogglePin,
  categoryFilter,
  onChangeCategoryFilter,
  heliOpFilter,
  onChangeHeliOpFilter,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [flightTab, setFlightTab] = useState<'positions'|'schedule'|'journey'>(initialFlightSection);
  useEffect(()=>setFlightTab(initialFlightSection),[initialFlightSection]);
  const journey=useJourneyPlan();

  const { airborne: filteredFlights, ground: filteredGroundReports } = useMemo(() => {
    const match = (f: AircraftTarget) => {
      if (categoryFilter === 'active_facility') {
        const matchesActive =
          f.destinationCode === activeFacility.code ||
          f.originCode === activeFacility.code ||
          f.destinationRigId === activeFacility.id ||
          f.distanceFromRefNm <= 35;
        if (!matchesActive) return false;
      } else if (!matchesAircraftCategory(f, categoryFilter)) {
        return false;
      }

      if (heliOpFilter !== 'all' && f.helicopterOperator !== heliOpFilter) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${f.callsign} ${f.flightNumber} ${f.registration} ${f.typeCode} ${f.typeFullName} ${f.operator} ${f.originCode} ${f.originName} ${f.destinationCode} ${f.destinationName} ${f.fieldOperatorServed || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    };
    return { airborne: [...flights].sort((a,b) => a.distanceFromRefNm - b.distanceFromRefNm).filter(match),
      ground: groundReports.filter(match) };
  }, [flights, groundReports, categoryFilter, heliOpFilter, searchQuery, activeFacility]);

  // Re-read whenever the flight list refreshes.
  const recentTurnbacks = useMemo(() => getRecentTurnbacks(), [flights]);

  const heliOperators: Array<'all' | HelicopterOperator> = [
    'all',
    'Bristow',
    'CHC',
    'NHV',
    'OHS',
    'HM Coastguard',
    'Irish Coast Guard',
    'Unknown',
  ];

  const boardTabs = <div className="grid grid-cols-3 gap-1 border-b border-slate-800 p-2">
    {(['positions','schedule','journey'] as const).map(tab => <button key={tab} onClick={() => setFlightTab(tab)} aria-pressed={flightTab === tab} className={`min-h-10 rounded-lg text-sm font-semibold cursor-pointer ${flightTab === tab ? 'bg-slate-800 text-white' : 'text-slate-400'}`}>{tab==='positions'?'Helicopters':tab==='schedule'?'Flight boards':`My journey${journey.legs.length?' ('+journey.legs.length+')':''}`}</button>)}
  </div>;
  if (flightTab!=='positions') return <div className="flex h-full min-h-0 flex-col bg-slate-950 text-slate-100">{boardTabs}<div className="min-h-0 flex-1 overflow-y-auto p-3">{flightTab==='schedule'?<ScheduleBoard base={shoreBase} bases={shoreBases} onOpenJourney={()=>setFlightTab('journey')}/>:
    <JourneyView reports={[...flights,...lastSeenFlights,...groundReports]} facility={activeFacility} onSelectFlight={onSelectFlight} onBrowseBoards={()=>setFlightTab('schedule')} onOpenWeather={onOpenWeather}/>}</div></div>;
  return (
    <div className="flex flex-col h-full bg-slate-950 text-slate-100">
      {boardTabs}
      {!!offshoreChecks?.length && <div className="px-3 pt-2"><OffshoreCheckStatus checks={offshoreChecks} /></div>}
      {/* Search & Traffic Filter Controls */}
      <div className="p-3 border-b border-slate-800 space-y-2.5"><OperatorStatusLinks />
        <div className="relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search aircraft"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Callsign, registration, type or operator"
            className="w-full pl-9 pr-3 py-2.5 sm:py-2 bg-slate-900 border border-slate-800 rounded-lg text-base sm:text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>

        <div className="grid min-w-0 grid-cols-2 gap-3">
          <label className="min-w-0 text-xs text-slate-400">Aircraft
            <select aria-label="Flight aircraft filter" value={categoryFilter} onChange={event=>onChangeCategoryFilter(event.target.value as typeof categoryFilter)} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 text-sm text-slate-100">
              <option value="all">All aircraft</option><option value="offshore_heli">Helicopters</option>
              <option value="active_facility">Near {activeFacility.code}</option><option value="coastguard_sar">Coastguard</option><option value="commercial_fixed_wing">Fixed wing</option>
              {categoryFilter==='military_cargo'&&<option value="military_cargo">Other aircraft</option>}
            </select>
          </label>
          <label className="min-w-0 text-xs text-slate-400">Helicopter operator
            <select aria-label="Flight helicopter operator" value={heliOpFilter} onChange={event=>onChangeHeliOpFilter(event.target.value as typeof heliOpFilter)} className="mt-1 min-h-11 w-full min-w-0 rounded-lg border border-slate-700 bg-slate-900 px-2 text-sm text-slate-100">
              {heliOperators.map(op=><option key={op} value={op}>{op==='all'?'All operators':op}</option>)}
            </select>
          </label>
        </div>
        <div className="flex min-h-6 items-center justify-between gap-2 text-xs text-slate-400" aria-label="Flight filter results">
          <span>{filteredFlights.length} airborne · {filteredGroundReports.length} ground{feedState==='partial'?' · partial coverage':feedState==='unavailable'?' · feed unavailable':feedState==='loading'?' · connecting':''}</span>
          {(categoryFilter!=='all'||heliOpFilter!=='all'||searchQuery.trim())&&<button onClick={()=>{onChangeCategoryFilter('all');onChangeHeliOpFilter('all');setSearchQuery('');}} className="min-h-9 px-2 font-semibold text-cyan-300">Clear filters</button>}
        </div>
      </div>

      {/* Recent air-turnbacks (return to base), kept after the aircraft lands and drops off the feed */}
      {recentTurnbacks.length > 0 && (
        <div className="p-3 border-b border-red-900/60 bg-red-950/30 space-y-1.5">
          <p className="text-xs font-semibold text-red-300 flex items-center gap-1.5">
            <Undo2 className="w-3.5 h-3.5" /> Turned back to base · last 3 hours
          </p>
          {recentTurnbacks.map((t) => {
            const live = flights.find((f) => f.hex === t.hex);
            return (
              <button
                key={t.hex}
                onClick={() => live && onSelectFlight(live)}
                disabled={!live}
                className="w-full text-left min-h-[36px] px-2 py-1.5 rounded-md bg-slate-950/70 border border-red-900/50 text-[11px] text-slate-300 enabled:hover:border-red-500 enabled:cursor-pointer"
              >
                <span className="font-mono font-bold text-white">{t.callsign}</span>
                <span className="text-slate-500"> · {t.typeCode} · </span>
                {describeTurnback(t)}
                <span className="text-slate-500"> · {t.status === 'landed' && t.backAt ? 'back ' + hhmm(t.backAt) : 'turned ' + hhmm(t.turnedAt)}</span>
              </button>
            );
          })}
          <p className="text-[10px] text-slate-500">
            Spotted from the live track while this page is open. The reason isn't published: it could be a technical fault, weather or a planned check flight.
          </p>
        </div>
      )}

      {/* Flight Board List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/80">
        <div className="p-3"><GroundReports reports={filteredGroundReports} facility={activeFacility} compactEmpty /></div>
        {filteredFlights.length === 0 ? (
          <div className="p-8 text-center">
            <p className="text-sm text-slate-400">
              No active flights match your current filter.
            </p>
            <button
              onClick={() => {
                onChangeCategoryFilter('all');
                onChangeHeliOpFilter('all');
                setSearchQuery('');
              }}
              className="mt-3 px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-cyan-400 rounded-md text-xs font-medium cursor-pointer"
            >
              Reset Flight Filters
            </button>
          </div>
        ) : (
          filteredFlights.map((flight) => {
            const isSelected = selectedFlight?.hex === flight.hex;
            const isPinned = pinnedFlightHex === flight.hex;
            const isSar = flight.category === 'coastguard_sar';

            return (
              <article
                key={flight.hex}
                aria-label={`Aircraft report ${flight.callsign}`}
                className={`p-3 transition-colors flex items-center justify-between gap-3 ${
                  isSelected
                    ? 'bg-cyan-950/40'
                    : isPinned
                    ? 'bg-amber-950/25'
                    : 'hover:bg-slate-900/70'
                }`}
              >
                <button onClick={() => onSelectFlight(flight)} aria-label={`View aircraft report ${flight.callsign}`} className="min-h-11 min-w-0 flex-1 text-left cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-cyan-300">
                  {/* Top Line: Callsign, Aircraft Type & Field/Operator */}
                  <div className="flex items-center gap-1.5 text-xs">
                    {isSar && <ShieldAlert className="w-3.5 h-3.5 text-orange-400 shrink-0" />}
                    <span className="font-mono text-sm font-bold text-white whitespace-nowrap">
                      {flight.callsign}
                    </span>
                    {flight.turnback && (
                      <span
                        title={describeTurnback(flight.turnback)}
                        className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold tracking-wide whitespace-nowrap"
                      >
                        RTB
                      </span>
                    )}
                  </div>
                  <span title={flight.typeFullName} className="mt-1 block truncate text-xs font-medium text-cyan-300">{flight.typeFullName}</span>
                  <span title={`${flight.registration} · ${flight.operator}`} className="mt-1 block truncate text-[11px] text-slate-400">{flight.registration} · {flight.operator}</span>
                  {flight.turnback ? (
                    <div className="text-[11px] text-red-300 mt-1">{describeTurnback(flight.turnback)} · {positionLabel(flight)}</div>
                  ) : (
                    <div className="text-[11px] text-slate-400 mt-1">Route & times not reported · {positionLabel(flight)}</div>
                  )}
                </button>

                {/* Right Column: Live Speed/Alt & Pin Button */}
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-xs font-semibold text-white">
                      {reported(flight.altitudeReported, flight.altitudeFt, ' ft')}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {reported(flight.speedReported, flight.groundSpeedKts, ' kt')} · {flight.distanceFromRefNm} NM
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onTogglePin(flight.hex);
                    }}
                    title="Pin tracked aircraft"
                    aria-label={isPinned ? 'Unpin tracked aircraft' : 'Pin tracked aircraft'}
                    className={`min-w-[44px] min-h-[44px] rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
                      isPinned
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-slate-900 hover:bg-slate-800 text-slate-400 border-slate-800'
                    }`}
                  >
                    <Pin className="w-4 h-4" />
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>
    </div>
  );
};
