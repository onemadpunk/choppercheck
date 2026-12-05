import React, { useMemo, useState } from 'react';
import type { AircraftTarget, AirframePresetId, DayFlightWindowSummary, InstallationOrAirport, WeatherModelId } from '../types/radar';
import { ScheduleBoard } from './ScheduleBoard';
import { CrewNavigation } from './CrewNavigation';
import { FlightPositions } from './FlightPositions';
import { JourneyView } from './JourneyView';
import { useJourneyPlan } from '../hooks/JourneyPlan';
import { reportAge } from '../utils/aircraftMemory';
import type { OffshoreCheck } from '../types/coverage';
import { isRotaryAircraft } from '../utils/dataQuality';
import { plainDayAnswer } from '../utils/solarAndMetUtils';
import { calculateDistanceNm } from '../data/aircraftDecoder';
import { operatorPhrase } from './SimpleFlightAnswer';
import { WeatherStaleNote } from './WeatherStaleNote';
import {
  buildMarineTrafficUrl,
  buildVesselFinderUrl,
  KINGFISHER_RIG_MOVES_URL,
} from '../services/rigPositionService';
import { AIRFRAME_PRESETS } from '../services/multiModelWeatherService';
import {
  fetchOffshoreBuoyStations,
  findNearestOffshoreBuoys,
} from '../services/offshoreBuoyService';
import { shareOrDownloadWeatherCard } from '../utils/weatherCardExporter';

/**
 * The new Simple view home screen: one rig, the answer for today and the next two days in plain words, the
 * helicopters near the rig, and a share button. Everything else is one tap away (Map, Rigs, Pro view).
 */

const NEAR_RIG_NM = 50;
const OFFSHORE_TYPES = new Set(['FPSO', 'Fixed Platform', 'Semi-Sub', 'Jack-Up', 'Norwegian Hub']);
const LAND_TYPES = new Set(['Shore Heliport', 'UK Airport', 'SAR Base']);
const SECTOR_LABELS: Array<[string, string]> = [
  ['apache_north_sea', 'Forties & Beryl'],
  ['uk_north_sea', 'Central & Northern North Sea'],
  ['west_of_shetland', 'West of Shetland'],
  ['southern_north_sea', 'Southern North Sea'],
  ['irish_sea', 'Irish Sea'],
  ['norway_ncs', 'Norway'],
];

const dayKeyOf = (d: Date) => d.toISOString().slice(0, 10);

type Tone = 'go' | 'caution' | 'hold';
const toneOf = (s: DayFlightWindowSummary['overallStatus']): Tone => (s === 'GO' ? 'go' : s === 'CAUTION' ? 'caution' : 'hold');

const TONE = {
  go: { card: 'bg-[#0f2a22] border-[#1f5c47]', head: 'text-[#ecfdf5]', sub: 'text-[#d1fae5]', label: 'text-[#a7f3d0]', word: 'text-[#6ee7b7]', stroke: '#34d399' },
  caution: { card: 'bg-[#2b230c] border-[#6b5414]', head: 'text-[#fffbeb]', sub: 'text-[#fde68a]', label: 'text-[#fde68a]', word: 'text-[#fde68a]', stroke: '#fbbf24' },
  hold: { card: 'bg-[#2e1218] border-[#7a2636]', head: 'text-[#fff1f2]', sub: 'text-[#fecdd3]', label: 'text-[#fecdd3]', word: 'text-[#fecdd3]', stroke: '#fb7185' },
};

function StatusIcon({ tone, size }: { tone: Tone; size: number }) {
  const stroke = TONE[tone].stroke;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
      {tone === 'go' && (<><circle cx="12" cy="12" r="10" /><path d="m7.5 12.5 3 3 6-6.5" /></>)}
      {tone === 'caution' && (<><path d="M12 3 2 20h20L12 3z" /><path d="M12 10v4" /><path d="M12 17h.01" /></>)}
      {tone === 'hold' && (<><circle cx="12" cy="12" r="10" /><path d="m8.5 8.5 7 7" /><path d="m15.5 8.5-7 7" /></>)}
    </svg>
  );
}

function rigLabel(f: InstallationOrAirport): string {
  return f.shortName.replace(/\s*\([A-Z0-9]{2,6}\)\s*$/, '') || f.name;
}

export function SimpleHome({
  facility,
  facilities,
  favoriteIds,
  hasChosenRig,
  daySummaries,
  hasForecast,
  flights,
  feedState,
  lastSeenFlights, groundReports = [], feedProvider, feedCheckedAt, offshoreChecks, motionEnabled, weatherLoading, forecastCheckedAt,
  cachedForecastSavedAt, weatherModelId, airframePresetId, shoreBase, shoreBases,
  onRefreshWeather, onOpenWeather,
  initialScreen = 'home',
  onSelectFacility,
  onOpenMap,
  onSelectFlight,
  onOpenPro,
  onUseOldLook,
}: {
  facility: InstallationOrAirport;
  facilities: InstallationOrAirport[];
  favoriteIds: string[];
  hasChosenRig: boolean;
  daySummaries: DayFlightWindowSummary[];
  hasForecast: boolean;
  flights: AircraftTarget[];
  feedState: 'loading' | 'available' | 'partial' | 'unavailable';
  lastSeenFlights: AircraftTarget[];
  groundReports?: AircraftTarget[];
  feedProvider: string;
  feedCheckedAt: number | null;
  offshoreChecks?: OffshoreCheck[];
  motionEnabled?: boolean;
  weatherLoading: boolean;
  forecastCheckedAt: number | null;
  cachedForecastSavedAt: string | null;
  weatherModelId: WeatherModelId;
  airframePresetId: AirframePresetId;
  shoreBase: InstallationOrAirport;
  shoreBases: InstallationOrAirport[];
  onRefreshWeather: () => void;
  onOpenWeather: () => void;
  initialScreen?: 'home' | 'rigs' | 'flights';
  onSelectFacility: (f: InstallationOrAirport) => void;
  onOpenMap: () => void;
  onSelectFlight: (f: AircraftTarget) => void;
  onOpenPro: () => void;
  onUseOldLook: () => void;
}) {
  const [screen, setScreen] = useState<'home' | 'rigs' | 'flights'>(hasChosenRig ? initialScreen : 'rigs');
  const [flightTab, setFlightTab] = useState<'positions' | 'schedule' | 'journey'>('positions');
  const journey=useJourneyPlan();
  const [query, setQuery] = useState('');
  const [shareNote, setShareNote] = useState<string | null>(null);
  const [exportingCard, setExportingCard] = useState(false);

  const now = new Date();
  const todayKey = dayKeyOf(now);
  const tomorrowKey = dayKeyOf(new Date(now.getTime() + 24 * 3600 * 1000));
  const days = daySummaries
    .filter((d) => d.dayKey >= todayKey)
    .filter((d) => !(d.dayKey === todayKey && d.coversDaytime === false))
    .slice(0, 3);
  const dayLabel = (d: DayFlightWindowSummary) =>
    d.dayKey === todayKey ? 'Today' : d.dayKey === tomorrowKey ? 'Tomorrow' : d.dayNameFull;

  const nearby = useMemo(
    () =>
      flights
        .filter(
          (f) =>
            isRotaryAircraft(f) &&
            (f.destinationCode === facility.code ||
              f.originCode === facility.code ||
              calculateDistanceNm(f.lat, f.lon, facility.lat, facility.lon) <= NEAR_RIG_NM)
        )
        .slice(0, 4),
    [flights, facility]
  );

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const match = (f: InstallationOrAirport) => {
      if (tokens.length === 0) return true;
      const haystack = [f.shortName, f.name, f.code, f.fieldOperator, ...(f.heliAdminAliases || [])].join(' ').toLowerCase();
      return tokens.every((tok) => haystack.includes(tok));
    };
    const fav = favoriteIds
      .map((id) => facilities.find((f) => f.id === id))
      .filter((f): f is InstallationOrAirport => !!f && (OFFSHORE_TYPES.has(f.assetType) || LAND_TYPES.has(f.assetType)) && match(f));
    const out: Array<{ label: string; items: InstallationOrAirport[] }> = [];
    if (hasChosenRig && fav.length && !q) out.push({ label: 'Your rigs', items: fav });
    for (const [sector, label] of SECTOR_LABELS) {
      const items = facilities.filter((f) => f.sector === sector && OFFSHORE_TYPES.has(f.assetType) && match(f));
      if (items.length) out.push({ label, items });
    }
    const land = facilities.filter((f) => LAND_TYPES.has(f.assetType) && match(f));
    if (land.length) out.push({ label: 'Heliports and airports', items: land });
    return out;
  }, [facilities, favoriteIds, query, hasChosenRig]);

  const share = async () => {
    const lines = days.map((d) => {
      const a = plainDayAnswer(d);
      return `${dayLabel(d)}: ${a.headline}${a.cause ? ` (${a.cause})` : ''}`;
    });
    const text =
      `Helicopter flights to ${rigLabel(facility)}, weather outlook:\n${lines.join('\n')}\n` +
      `This is a weather estimate. ${operatorPhrase(facility.helicopterOperators)} makes the call.`;
    const url = `https://choppercheck.com/?rig=${encodeURIComponent(facility.id)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'ChopperCheck', text, url });
        return;
      }
    } catch {
      return; // cancelled
    }
    try {
      await navigator.clipboard.writeText(`${text}\n${url}`);
      setShareNote('Copied. Paste it into a message.');
    } catch {
      window.open(`https://wa.me/?text=${encodeURIComponent(`${text}\n${url}`)}`, '_blank', 'noopener');
    }
  };

  const nav = <CrewNavigation active={screen === 'home' ? 'today' : screen} onNavigate={tab => {
    if (tab === 'map') onOpenMap();
    else setScreen(tab === 'today' ? 'home' : tab);
  }} />;

  const header = (
    <header className="cc-app-header flex items-center justify-between px-4 pt-4 pb-2">
      <div className="flex items-center gap-2.5">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 6h18" /><path d="M12 6v3" /><rect x="6" y="9" width="10" height="6" rx="3" /><path d="M16 12h5" /><path d="M8 18h6" /><path d="M11 15v3" />
        </svg>
        <span className="text-[19px] font-bold tracking-tight">ChopperCheck</span>
      </div>
      <button onClick={onOpenPro} className="min-h-[44px] px-3.5 rounded-full border border-[#2a3a57] text-[#cbd5e1] text-[14px] font-semibold cursor-pointer hover:bg-[#131c2e]">
        Pro view
      </button>
    </header>
  );

  if (screen === 'rigs') {
    return (
      <div className="min-h-[100dvh] bg-[#0b1220] text-[#e6edf7] pb-20">
        <div className="max-w-3xl mx-auto">
          {header}
          <div className="px-4 pb-4 flex flex-col gap-3">
            <h1 className="text-[22px] font-bold">{hasChosenRig ? 'Change rig' : 'Which rig are you going to?'}</h1>
            <label className="flex flex-col gap-1 text-[13px] text-[#9fb0c8]">
              Search
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rig, platform or airport name"
                className="min-h-[48px] px-4 rounded-xl bg-[#131c2e] border border-[#22304a] text-[16px] text-[#e6edf7] placeholder:text-[#6b7c96] focus:outline-none focus:border-[#38bdf8]"
              />
            </label>
            {groups.length === 0 && <p className="text-[15px] text-[#9fb0c8]">Nothing matches "{query}".</p>}
            {groups.map((g) => (
              <section key={g.label} className="flex flex-col gap-1.5">
                <h2 className="text-[13px] font-semibold text-[#9fb0c8] uppercase tracking-wide mt-2">{g.label}</h2>
                <ul className="rounded-2xl bg-[#131c2e] border border-[#22304a] divide-y divide-[#22304a] overflow-hidden">
                  {g.items.map((f) => (
                    <li key={g.label + f.id}>
                      <button
                        onClick={() => {
                          onSelectFacility(f);
                          setQuery('');
                          setScreen('home');
                        }}
                        className={`w-full min-h-[52px] px-4 py-2 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[#182339] ${f.id === facility.id && hasChosenRig ? 'text-[#38bdf8]' : ''}`}
                      >
                        <span className="text-[16px] font-medium">{rigLabel(f)}</span>
                        <span className="text-[12px] text-[#9fb0c8]">{f.assetType === 'UK Airport' ? 'Airport' : f.assetType}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
        {hasChosenRig && nav}
      </div>
    );
  }

  const hero = days[0];
  const heroTone = hero ? toneOf(hero.overallStatus) : null;
  const heroAnswer = hero ? plainDayAnswer(hero) : null;
  const flightsKnown = feedState === 'available' || feedState === 'partial';
  const clock = (value: number | string) => new Date(value).toLocaleTimeString('en-GB', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }) + ' UTC';

  if (screen === 'flights') return <div className="min-h-[100dvh] bg-[#0b1220] text-[#e6edf7] pb-24"><div className="max-w-3xl mx-auto">{header}<main className="space-y-5 px-4 pt-3 pb-6">
    <div className="flex items-center justify-between gap-3"><div><p className="text-xs text-slate-400">Your rig</p><h1 className="text-lg font-bold">{rigLabel(facility)}</h1></div><button onClick={() => setScreen('rigs')} className="min-h-11 px-3 text-sm font-semibold text-cyan-300 cursor-pointer">Change</button></div>
    <div className="grid grid-cols-3 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1" aria-label="Flight views">
      {(['positions','schedule','journey'] as const).map(tab => <button key={tab} aria-pressed={flightTab === tab} onClick={() => setFlightTab(tab)} className={`min-h-11 rounded-lg text-sm font-semibold cursor-pointer ${flightTab === tab ? 'bg-slate-800 text-white' : 'text-slate-400'}`}>{tab === 'positions' ? 'Helicopters' : tab==='schedule'?'Flight boards':`My journey${journey.legs.length?' ('+journey.legs.length+')':''}`}</button>)}
    </div>
    {flightTab === 'positions' ? <FlightPositions flights={flights} lastSeenFlights={lastSeenFlights} groundReports={groundReports} facility={facility} facilities={facilities} feedState={feedState} offshoreChecks={offshoreChecks} motionEnabled={motionEnabled} onSelectFlight={onSelectFlight} /> : flightTab==='schedule'?<ScheduleBoard base={shoreBase} bases={shoreBases} onOpenJourney={()=>setFlightTab('journey')}/>:
      <JourneyView reports={[...flights,...lastSeenFlights,...groundReports]} facility={facility} onSelectFlight={onSelectFlight} onBrowseBoards={()=>setFlightTab('schedule')} onOpenWeather={onOpenWeather}/>}
  </main></div>{nav}</div>;

  return (
    <div className="min-h-[100dvh] bg-[#0b1220] text-[#e6edf7] pb-20">
      <div className="max-w-5xl mx-auto">
        {header}
        <main className="px-4 pb-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div
            className="lg:col-span-2 flex items-center justify-between gap-3 min-h-[76px] px-4 py-3 rounded-2xl bg-[#131c2e] border border-[#22304a]"
          >
            <button onClick={onOpenWeather} aria-label={`Full rig details for ${rigLabel(facility)}`} className="flex flex-1 flex-col gap-0.5 min-w-0 text-left cursor-pointer">
              <span className="text-[12px] text-[#9fb0c8] font-medium">Your rig</span>
              <span className="text-[18px] font-bold truncate">{rigLabel(facility)}</span>
              {facility.primaryShoreBase && (
                <span className="text-[13px] text-[#9fb0c8] truncate">
                  {facility.regionLabel ? facility.regionLabel.split('·')[0].trim() : `Base ${facility.primaryShoreBase}`}
                </span>
              )}
              <span className="mt-1 text-sm font-semibold text-cyan-300">Full rig details →</span>
            </button>
            <button onClick={() => setScreen('rigs')} aria-label="Change rig" className="min-h-11 px-2 text-[14px] text-[#7dd3fc] font-semibold shrink-0 cursor-pointer">Change</button>
          </div>

          <div className="lg:col-span-2 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-400" aria-label="Data status">
            <span className="flex items-center gap-2"><span className={`h-1.5 w-1.5 rounded-full ${flightsKnown ? 'bg-cyan-400' : 'bg-amber-400'}`} />{feedState === 'partial' ? 'Partial aircraft coverage' : feedState === 'unavailable' ? 'Aircraft feed unavailable' : feedState === 'loading' ? 'Connecting to aircraft feeds' : 'Aircraft reports available'}</span>
            <span>{feedCheckedAt ? `Feed checked ${clock(feedCheckedAt)}` : 'Awaiting first aircraft update'}</span>
          </div>

          {facility.isMobileUnit && facility.mmsi && (() => {
            const mtUrl = buildMarineTrafficUrl(facility.mmsi);
            const vfUrl = buildVesselFinderUrl(facility.imo);
            const hasLiveAis = typeof facility.aisUpdatedAt === 'number';
            return (
              <div className="rounded-xl bg-[#131c2e] border border-[#22304a] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[13px]">
                <span className="text-[#cbd5e1]">
                  {hasLiveAis
                    ? `Live AIS rig position (${facility.aisSource || 'AIS'})`
                    : 'Mobile rig — check live location:'}
                </span>
                <span className="flex flex-wrap items-center gap-3">
                  {mtUrl && (
                    <a
                      href={mtUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#7dd3fc] underline font-medium"
                    >
                      MarineTraffic ↗
                    </a>
                  )}
                  {vfUrl && (
                    <a
                      href={vfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-[#7dd3fc] underline font-medium"
                    >
                      VesselFinder ↗
                    </a>
                  )}
                  <a
                    href={KINGFISHER_RIG_MOVES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#9fb0c8] underline"
                  >
                    Rig Moves ↗
                  </a>
                </span>
              </div>
            );
          })()}

          <WeatherStaleNote />

          {!hasForecast || !hero || !heroTone || !heroAnswer ? (
            <section className="rounded-[20px] bg-[#131c2e] border border-[#22304a] p-5 text-[16px] text-[#cbd5e1]" aria-live="polite">
              <h1 className="text-lg font-bold text-white">{weatherLoading ? 'Getting your weather outlook…' : 'Weather outlook unavailable'}</h1>
              <p className="mt-2 text-sm text-slate-400">{weatherLoading ? 'Loading the forecast for your selected rig.' : 'There is no usable forecast for this location yet. Check your operator’s updates.'}</p>
              <button onClick={onRefreshWeather} disabled={weatherLoading} className="mt-4 min-h-11 rounded-full border border-slate-600 px-4 text-sm text-cyan-300 disabled:opacity-50 cursor-pointer">{weatherLoading ? 'Loading…' : 'Try weather again'}</button>
            </section>
          ) : (
            <>
              <section aria-label={dayLabel(hero)} className={`rounded-[20px] border p-5 flex flex-col gap-2.5 ${TONE[heroTone].card}`}>
                <span className={`text-[13px] font-semibold uppercase tracking-wider ${TONE[heroTone].label}`}>{dayLabel(hero)}</span>
                <div className="flex items-center gap-3">
                  <StatusIcon tone={heroTone} size={40} />
                  <h1 className={`m-0 text-[28px] leading-tight font-bold ${TONE[heroTone].head}`}>{heroAnswer.headline}</h1>
                </div>
                <p className={`m-0 text-[16px] leading-snug ${TONE[heroTone].sub}`}>
                  {heroAnswer.cause
                    ? `Main reason: ${heroAnswer.cause}.`
                    : 'The weather looks within helicopter limits during the day.'}
                </p>
              </section>

              {days.length > 1 && (
                <section aria-label="Next days" className="rounded-2xl bg-[#131c2e] border border-[#22304a] divide-y divide-[#22304a]">
                  {days.slice(1).map((d) => {
                    const t = toneOf(d.overallStatus);
                    const a = plainDayAnswer(d);
                    return (
                      <div key={d.dayKey} className="flex items-start gap-3 px-4 py-3.5">
                        <StatusIcon tone={t} size={26} />
                        <div className="flex flex-col gap-0.5">
                          <span className="text-[13px] text-[#9fb0c8] font-semibold">{dayLabel(d)}</span>
                          <span className={`text-[17px] font-bold ${TONE[t].word}`}>{a.headline}</span>
                          {a.cause && <span className="text-[14px] text-[#b6c3d6]">Main reason: {a.cause}</span>}
                        </div>
                      </div>
                    );
                  })}
                </section>
              )}
            </>
          )}

          <section aria-label="Helicopters near your rig" className="rounded-2xl bg-[#131c2e] border border-[#22304a] p-4 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[15px] font-semibold">
                {!flightsKnown
                  ? feedState === 'loading'
                    ? 'Looking for airborne helicopters…'
                    : 'Live helicopter positions are unavailable just now'
                  : nearby.length === 0
                  ? 'No fresh airborne helicopter reports within 50 NM'
                  : `${nearby.length} airborne helicopter${nearby.length > 1 ? 's' : ''} near your rig`}
              </span>
              <button onClick={() => { setFlightTab('positions'); setScreen('flights'); }} className="min-h-[44px] px-3 text-[14px] text-[#7dd3fc] font-semibold cursor-pointer shrink-0">
                All reports →
              </button>
            </div>
            {flightsKnown &&
              nearby.map((f) => (
                <button
                  key={f.hex}
                  onClick={() => onSelectFlight(f)}
                  className="flex items-center justify-between gap-3 min-h-[48px] px-3 rounded-xl border border-[#22304a] bg-[#0f1828] text-left cursor-pointer hover:bg-[#182339]"
                >
                  <span className="text-[14px] min-w-0 truncate">
                    {f.destinationCode === facility.code
                      ? 'Heading to your rig'
                      : f.originCode === facility.code
                      ? 'Leaving your rig'
                      : `${Math.round(calculateDistanceNm(f.lat, f.lon, facility.lat, facility.lon))} NM away`}
                    <span className="text-[#9fb0c8]"> · {f.callsign}</span>
                    <span className="block mt-1 text-xs text-slate-400">{f.registration} · report {reportAge(f.observedAt)}</span>
                  </span>
                  <span className="text-[14px] text-[#7dd3fc] font-semibold shrink-0">Details</span>
                </button>
              ))}
            <p className="text-xs text-slate-500">{feedProvider || 'ADS-B sources'} · A nearby helicopter is not a confirmed inbound flight.</p>
          </section>

          <button onClick={() => { setFlightTab('schedule'); setScreen('flights'); }} className="rounded-2xl border border-slate-700/70 bg-slate-900/70 p-5 text-left cursor-pointer hover:border-cyan-700">
            <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Crew change</span>
            <span className="mt-2 block text-xl font-bold">Departures &amp; returns →</span>
            <span className="mt-2 block text-sm text-slate-400">Airport and operator boards for {shoreBase.shortName}. Check your flight’s published status.</span>
          </button>
          <button onClick={onOpenWeather} className="rounded-2xl border border-slate-700/70 bg-slate-900/70 p-5 text-left cursor-pointer hover:border-cyan-700">
            <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Weather detail</span>
            <span className="mt-2 block text-xl font-bold">Full rig &amp; weather details →</span>
            <span className="mt-2 block text-sm text-slate-300">Seven-day outlook, wind, waves, cloud, deck motion, route and shore weather.</span>
            <span className="mt-2 block text-sm text-slate-400">{weatherModelId === 'ukmo_seamless' ? 'UKMO UKV / Global' : weatherModelId} · {airframePresetId}</span>
            <span className="mt-1 block text-xs text-slate-500">{cachedForecastSavedAt ? `Saved forecast from ${clock(cachedForecastSavedAt)}` : forecastCheckedAt ? `Forecast checked ${clock(forecastCheckedAt)}` : 'Forecast not loaded'}</span>
          </button>

          <p className="m-0 text-[13px] leading-snug text-[#9fb0c8]">
            This is a weather estimate. {operatorPhrase(facility.helicopterOperators)} makes the call, so check their texts or app.
          </p>

          {hasForecast && days.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button onClick={() => void share()} className="min-h-[48px] rounded-full bg-[#38bdf8] text-[#06202e] text-[15px] font-bold cursor-pointer hover:bg-[#7dd3fc]">
                Send to family
              </button>
              <button
                disabled={exportingCard}
                onClick={() => {
                  void (async () => {
                    setExportingCard(true);
                    try {
                      const shoreBase =
                        facilities.find((f) => f.code === facility.primaryShoreBase) || facility;
                      const stations = await fetchOffshoreBuoyStations();
                      const nearestBuoy =
                        findNearestOffshoreBuoys(facility.lat, facility.lon, stations, 150, 1)[0] ??
                        null;
                      const res = await shareOrDownloadWeatherCard({
                        facility,
                        shoreBase,
                        preset: AIRFRAME_PRESETS[airframePresetId],
                        modelName: weatherModelId === 'ukmo_seamless' ? 'UKMO UKV / Global' : weatherModelId,
                        daySummaries,
                        nearestBuoy,
                        activeWindGustKts: hero?.maxGustKts ?? null,
                        activeWaveM: hero?.maxWaveM ?? null,
                        activeCeilingFt: hero?.minCeilingFt ?? null,
                        activeFreezeFt: null,
                      });
                      setShareNote(
                        res === 'shared'
                          ? 'Weather card ready to share.'
                          : res === 'downloaded'
                          ? 'Weather card PNG saved.'
                          : 'Could not create weather card.'
                      );
                    } finally {
                      setExportingCard(false);
                    }
                  })();
                }}
                className="min-h-[48px] rounded-full bg-[#131c2e] border border-[#38bdf8]/60 text-[#bae6fd] text-[15px] font-bold cursor-pointer hover:bg-[#1a2840] disabled:opacity-60"
              >
                {exportingCard ? 'Making card…' : 'Share image card'}
              </button>
            </div>
          )}
          {shareNote && <p className="m-0 text-center text-[13px] text-[#9fb0c8]" role="status">{shareNote}</p>}

          <button onClick={onUseOldLook} className="min-h-[44px] text-[13px] text-[#9fb0c8] underline underline-offset-2 cursor-pointer">
            Switch back to the old look
          </button>
        </main>
      </div>
      {nav}
    </div>
  );
}
