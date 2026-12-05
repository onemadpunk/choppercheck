import { fetchAircraftDossier, type EnrichedAircraftDossier } from '../services/aircraftDossier';
import { applyAircraftReference } from '../services/aircraftDirectory';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AircraftTarget, InstallationOrAirport } from '../types/radar';
import { buildFlightShareText, getWhatsAppShareUrl, playCockpitAlertChime } from '../utils/alertsAndShare';
import { coordinate, reported } from '../utils/dataQuality';
import { OperatorStatusLinks } from './OperatorStatusLinks';
import { describeTurnback } from '../utils/turnbackDetection';
import { INSTALLATIONS_AND_AIRPORTS } from '../data/installationsAndAirports';
import { calculateBearingDeg, calculateDistanceNm } from '../data/aircraftDecoder';
import { Bell, Camera, Compass, Copy, ExternalLink, Navigation, Pin, PlaneTakeoff, PlaneLanding, Share2, Volume2, Wind, X } from 'lucide-react';
import type { FlightBoardRouteState } from '../hooks/useFlightBoardRoute';
import { PublishedFlightRouteCard } from './PublishedFlightRoute';
import { TrackingStatus } from './TrackingStatus';
import { OffshoreCheckStatus } from './OffshoreCheckStatus';
import type { OffshoreCheck } from '../types/coverage';

interface Props {
  flight: AircraftTarget;
  boardRoute?: FlightBoardRouteState;
  offshoreChecks?: OffshoreCheck[];
  landingSites?: InstallationOrAirport[];
  motionEnabled?: boolean;
  activeFacility: InstallationOrAirport;
  isPinned: boolean;
  onTogglePin: (hex: string) => void;
  alertsEnabled: boolean;
  onToggleAlerts: () => void;
  onClose?: () => void;
  onCenterOnFlight: (flight: AircraftTarget) => void;
}

export const FlightDossierPanel: React.FC<Props> = ({
  flight,
  boardRoute,
  offshoreChecks,
  landingSites = INSTALLATIONS_AND_AIRPORTS,
  motionEnabled,
  activeFacility,
  isPinned,
  onTogglePin,
  alertsEnabled,
  onToggleAlerts,
  onClose,
  onCenterOnFlight,
}) => {
  const [copied, setCopied] = useState(false);
  const [loadedDossier, setLoadedDossier] = useState<{hex:string;data:EnrichedAircraftDossier} | null>(null);
  const dossier = loadedDossier?.hex === flight.hex ? loadedDossier.data : null;
  const [loadingDossier, setLoadingDossier] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  const directoryFlight = applyAircraftReference(flight, dossier?.reference);
  const displayFlight = applyAircraftReference(directoryFlight, dossier?.metadataReference);
  const identityReferences = [directoryFlight.identityReference, displayFlight.identityReference]
    .filter((ref,index,all) => ref && all.findIndex(other=>other?.sourceName === ref.sourceName) === index);
  useEffect(() => setPhotoFailed(false), [flight.hex, dossier?.photoUrl]);
  const stalePosition = flight.observedAt === undefined || Date.now() - flight.observedAt > 45_000;

  // Look up by the aircraft, not by every small change in what the feeds report: the panel re-renders every
  // couple of seconds, and restarting on a flickering callsign or registration cancelled the photo lookup each
  // time, so on a slow phone connection it never finished. A registration or callsign that turns up later
  // (it was missing before) starts one more lookup.
  const lookupReg = flight.registration && flight.registration !== 'Unknown' && !flight.identityReference?.fields.includes('registration') ? flight.registration : '';
  const lookupType = flight.typeCode !== 'ACFT' && !flight.identityReference?.fields.includes('type') ? flight.typeCode : '';
  const lookupCallsign = flight.callsign !== flight.hex ? flight.callsign : '';
  const stickyRef = useRef<{ hex: string; reg: string; callsign: string }>({ hex: '', reg: '', callsign: '' });
  if (stickyRef.current.hex !== flight.hex) stickyRef.current = { hex: flight.hex, reg: lookupReg, callsign: lookupCallsign };
  if (!stickyRef.current.reg && lookupReg) stickyRef.current = { ...stickyRef.current, reg: lookupReg };
  if (!stickyRef.current.callsign && lookupCallsign) stickyRef.current = { ...stickyRef.current, callsign: lookupCallsign };
  const { reg: stickyReg, callsign: stickyCallsign } = stickyRef.current;

  useEffect(() => {
    const controller = new AbortController();
    // Clear the previous aircraft's photo/route straight away, then show each piece as it arrives
    setLoadedDossier(null);
    setLoadingDossier(true);
    fetchAircraftDossier(flight.hex, stickyCallsign || flight.hex, stickyReg || 'Unknown', controller.signal, (partial) =>
      setLoadedDossier({hex:flight.hex,data:partial}), lookupType
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          setLoadedDossier({hex:flight.hex,data:res});
          setLoadingDossier(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadingDossier(false);
      });
    return () => controller.abort();
  }, [flight.hex, stickyCallsign, stickyReg, lookupType]);

  // Geometric offshore session origin & heading-aligned facility for helicopters / flights without an airline route
  const geometricTrackContext = useMemo(() => {
    if (stalePosition || flight.onGround) return { observedStartFacility: null, alignedAheadFacility: null };
    let observedStartFacility: { facility: InstallationOrAirport; distNm: number } | null = null;
    if (flight.trail && flight.trail.length > 0) {
      const firstPt = flight.trail[0];
      let bestDist = 6.5;
      for (const fac of INSTALLATIONS_AND_AIRPORTS) {
        const d = calculateDistanceNm(firstPt.lat, firstPt.lon, fac.lat, fac.lon);
        if (d < bestDist) {
          bestDist = d;
          observedStartFacility = { facility: fac, distNm: Number(d.toFixed(1)) };
        }
      }
    }

    let alignedAheadFacility: {
      facility: InstallationOrAirport;
      distNm: number;
      angleDiffDeg: number;
      etaMin: number | null;
    } | null = null;

    if (flight.trackReported && flight.speedReported && flight.groundSpeedKts >= 35) {
      const maxRangeNm = flight.isRotary ? 135 : 180;
      let bestScore = 999999;
      for (const fac of INSTALLATIONS_AND_AIRPORTS) {
        const distNm = calculateDistanceNm(flight.lat, flight.lon, fac.lat, fac.lon);
        if (distNm < 1.0 || distNm > maxRangeNm) continue;
        if (observedStartFacility && fac.id === observedStartFacility.facility.id && distNm < 15) continue;
        const brg = calculateBearingDeg(flight.lat, flight.lon, fac.lat, fac.lon);
        const diff = Math.abs(((flight.trackDeg - brg + 540) % 360) - 180);
        const maxAngle = distNm <= 20 ? 26 : 16;
        if (diff <= maxAngle) {
          const score = diff * 2.2 + distNm * 0.35;
          if (score < bestScore) {
            bestScore = score;
            alignedAheadFacility = {
              facility: fac,
              distNm: Number(distNm.toFixed(1)),
              angleDiffDeg: Math.round(diff),
              etaMin: Math.max(1, Math.round((distNm / flight.groundSpeedKts) * 60)),
            };
          }
        }
      }
    }

    return { observedStartFacility, alignedAheadFacility };
  }, [stalePosition, flight.onGround, flight.lat, flight.lon, flight.trackDeg, flight.trackReported, flight.speedReported, flight.groundSpeedKts, flight.isRotary, flight.trail]);

  const destDistanceAndEta = useMemo(() => {
    if (stalePosition || flight.onGround || !dossier?.destination?.lat || !dossier?.destination?.lon) return null;
    const distNm = calculateDistanceNm(flight.lat, flight.lon, dossier.destination.lat, dossier.destination.lon);
    const etaMin =
      flight.speedReported && flight.groundSpeedKts >= 40
        ? Math.max(1, Math.round((distNm / flight.groundSpeedKts) * 60))
        : null;
    return { distNm: Math.round(distNm), etaMin };
  }, [stalePosition, flight.onGround, dossier?.destination, flight.lat, flight.lon, flight.speedReported, flight.groundSpeedKts]);

  const trail = flight.trail;
  const maxAlt = Math.max(4000, ...trail.map((t) => t.altFt));
  const points = trail
    .map(
      (pt, i) =>
        ((i / Math.max(1, trail.length - 1)) * 280).toFixed(1) +
        ',' +
        (58 - Math.min(52, (pt.altFt / maxAlt) * 50)).toFixed(1)
    )
    .join(' ');

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(buildFlightShareText(flight, activeFacility.code));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const hasExtendedTelemetry =
    flight.iasKts !== undefined ||
    flight.tasKts !== undefined ||
    flight.mach !== undefined ||
    flight.windSpeedKts !== undefined ||
    flight.oatC !== undefined ||
    flight.navQnhHpa !== undefined ||
    flight.navAltitudeMcpFt !== undefined ||
    flight.altGeomFt !== undefined ||
    flight.rollDeg !== undefined ||
    flight.magHeadingDeg !== undefined ||
    flight.rssiDbfs !== undefined ||
    (flight.navModes && flight.navModes.length > 0);

  return (
    <div role="region" aria-label={`Aircraft details for ${flight.callsign}`} className="bg-slate-900 border border-slate-800 rounded-lg p-3.5 space-y-3 text-slate-200 text-xs">
      {/* Header Row */}
      <div className="flex justify-between items-start gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            {flight.isMilitary && (
              <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/50 text-amber-300 font-mono text-[10px] font-bold">
                MILITARY / GOV
              </span>
            )}
            {flight.adsbSourceType && (
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px] uppercase">
                {flight.adsbSourceType.replace(/_/g, ' ')}
              </span>
            )}
          </div>
          <h3 className="text-base font-bold text-white truncate mt-0.5">
            {flight.callsign} ·{' '}
            {displayFlight.typeFullName}
          </h3>
          <p className="text-slate-400 mt-0.5">
            Reg <strong className="text-slate-200">{displayFlight.registration}</strong> · Type{' '}
            <strong className="text-slate-200">{displayFlight.typeCode}</strong> · Hex{' '}
            <span className="font-mono">{flight.hex}</span>
          </p>
          <p className="text-slate-300">
            {displayFlight.operator}
          </p>
          {dossier?.fullTypeModel && dossier.typeCode === displayFlight.typeCode && <p className="text-[11px] text-slate-400">Airframe model: {dossier.manufacturer && !dossier.fullTypeModel.toLowerCase().startsWith(dossier.manufacturer.toLowerCase()) ? dossier.manufacturer + ' ' : ''}{dossier.fullTypeModel}</p>}
          {dossier?.registeredOwner && <p className="text-[11px] text-slate-400">Registered owner: {dossier.registeredOwner}{dossier.ownerCountry ? ` (${dossier.ownerCountry})` : ''}</p>}
          {dossier?.airlineName && <p className="text-[11px] text-slate-400">Published callsign airline: {dossier.airlineName}</p>}
          {identityReferences.map(ref => ref && <p key={ref.sourceName} className="text-[11px] text-slate-400 mt-1">
            Aircraft reference: <a className="text-cyan-400 underline" href={ref.sourceUrl} target="_blank" rel="noopener noreferrer">{ref.sourceName}</a>
            {ref.sourceName.startsWith('Mictronics') ? ' · source date ' : ref.sourceName.startsWith('ADSBDB') ? ' · looked up ' : ' · checked '}{ref.checkedAt.slice(0,10)}
            {ref.sourceName.startsWith('Mictronics') && <> · <a className="underline" href="/aircraft-directory/LICENSE.txt" target="_blank" rel="noopener noreferrer">ODC-By</a></>}
          </p>)}
        </div>

        <div className="flex gap-1.5 shrink-0">
          <button
            onClick={() => onTogglePin(flight.hex)}
            className={
              'min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-slate-800 cursor-pointer ' +
              (isPinned ? 'text-amber-300' : '')
            }
            aria-label={isPinned ? 'Unpin flight' : 'Pin flight'}
          >
            <Pin className="w-4 h-4" />
          </button>
          {onClose && (
            <button
              onClick={onClose}
              aria-label="Close flight details"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-800 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Real Aircraft Photograph Banner (Planespotters.net / ADSBDB) */}
      <TrackingStatus flight={flight} sites={landingSites} route={boardRoute?.guide} enabled={motionEnabled} />
      <OffshoreCheckStatus checks={offshoreChecks} compact />
      {dossier?.photoUrl && !photoFailed ? (
        <div className="relative rounded-lg overflow-hidden border border-slate-800 bg-slate-950">
          <a
            href={dossier.photoLink || dossier.photoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="block relative group"
          >
            <img
              src={dossier.photoUrl}
              alt={`${displayFlight.registration} ${displayFlight.typeFullName} — reference photograph`}
              onError={() => setPhotoFailed(true)}
              className="w-full h-36 sm:h-40 object-cover object-center"
              loading="lazy"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/95 via-slate-950/60 to-transparent px-2.5 py-1.5 flex items-center justify-between text-[10px] text-slate-300">
              <span className="flex items-center gap-1 truncate">
                <Camera className="w-3 h-3 text-cyan-400 shrink-0" />
                <span className="truncate">
                  {dossier.photographer ? `Photo © ${dossier.photographer}` : `Photo via ${dossier.photoSource}`}
                </span>
              </span>
              <span className="flex items-center gap-0.5 text-cyan-300 font-mono shrink-0 group-hover:underline">
                {dossier.photoSource} <ExternalLink className="w-2.5 h-2.5" />
              </span>
            </div>
          </a>
        </div>
      ) : <div role="status" aria-label="Aircraft photo availability" className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-400 flex items-center gap-2">
        <Camera className="h-4 w-4 shrink-0" />
        <span>{loadingDossier ? 'Looking up aircraft photo…' : photoFailed || dossier?.photoStatus === 'unavailable' ? 'Aircraft photo unavailable — the image service could not supply it.' : 'No aircraft photo returned by our photo sources.'}</span>
      </div>}

      {/* Turnback / RTB Alert Banner */}
      {!stalePosition && flight.turnback && (
        <div className="p-2.5 rounded border border-red-700 bg-red-950/40">
          <p className="font-bold text-red-200">
            <span className="mr-1.5 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] tracking-wide">
              RTB
            </span>
            {describeTurnback(flight.turnback)}
          </p>
          <p className="text-slate-300 mt-1">
            It left {flight.turnback.baseName} and turned round at{' '}
            {new Date(flight.turnback.turnedAt).toLocaleTimeString('en-GB', {
              hour: '2-digit',
              minute: '2-digit',
            })}{' '}
            without reaching a rig. The reason isn&apos;t published: it could be a technical fault,
            weather or a planned check flight.
          </p>
        </div>
      )}

      {/* From -> To Route Card (Published Callsign Route OR Observed Offshore Session Track) */}
      {boardRoute && <PublishedFlightRouteCard flight={flight} state={boardRoute} motionEnabled={motionEnabled} />}
      {!boardRoute?.match && <div className="p-2.5 bg-slate-950 rounded-lg border border-slate-800 space-y-2">
        {dossier?.origin || dossier?.destination ? (
          <>
            <div className="flex items-center justify-between text-[10px] font-mono text-cyan-400">
              <span>PUBLISHED CALLSIGN ROUTE ({flight.callsign})</span>
              {destDistanceAndEta && (
                <span className="text-emerald-300 font-bold">
                  {destDistanceAndEta.distNm} NM to dest
                  {destDistanceAndEta.etaMin ? ` · ~${destDistanceAndEta.etaMin}m` : ''}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="p-2 rounded bg-slate-900/90 border border-slate-800/90">
                <div className="flex items-center gap-1 text-[10px] font-mono text-slate-400">
                  <PlaneTakeoff className="w-3 h-3 text-cyan-400 shrink-0" />
                  <span>FROM (ORIGIN)</span>
                </div>
                {dossier.origin ? (
                  <>
                    <div className="text-sm font-bold font-mono text-white mt-0.5">
                      {dossier.origin.iata
                        ? `${dossier.origin.iata} / ${dossier.origin.icao}`
                        : dossier.origin.icao}
                    </div>
                    <div className="text-[11px] text-slate-200 truncate">{dossier.origin.name}</div>
                    {dossier.origin.city && (
                      <div className="text-[10px] text-slate-400 truncate">
                        {dossier.origin.city}
                        {dossier.origin.country ? `, ${dossier.origin.country}` : ''}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-xs text-slate-400 mt-1">Not listed</div>
                )}
              </div>

              <div className="p-2 rounded bg-slate-900/90 border border-slate-800/90">
                <div className="flex items-center gap-1 text-[10px] font-mono text-slate-400">
                  <PlaneLanding className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>TO (DESTINATION)</span>
                </div>
                {dossier.destination ? (
                  <>
                    <div className="text-sm font-bold font-mono text-white mt-0.5">
                      {dossier.destination.iata
                        ? `${dossier.destination.iata} / ${dossier.destination.icao}`
                        : dossier.destination.icao}
                    </div>
                    <div className="text-[11px] text-slate-200 truncate">
                      {dossier.destination.name}
                    </div>
                    {dossier.destination.city && (
                      <div className="text-[10px] text-slate-400 truncate">
                        {dossier.destination.city}
                        {dossier.destination.country ? `, ${dossier.destination.country}` : ''}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-xs text-slate-400 mt-1">Not listed</div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-1.5">
            {(geometricTrackContext.observedStartFacility ||
              geometricTrackContext.alignedAheadFacility) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pb-1.5 border-b border-slate-800/80">
                {geometricTrackContext.observedStartFacility && (
                  <div className="p-2 rounded bg-slate-900/90 border border-slate-800">
                    <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1">
                      <PlaneTakeoff className="w-3 h-3 text-cyan-400 shrink-0" />
                      <span>SESSION TRACK START</span>
                    </div>
                    <div className="text-xs font-bold text-white mt-0.5 truncate">
                      {geometricTrackContext.observedStartFacility.facility.shortName} (
                      {geometricTrackContext.observedStartFacility.facility.code})
                    </div>
                    <div className="text-[10px] text-slate-400">
                      First seen {geometricTrackContext.observedStartFacility.distNm} NM from facility
                    </div>
                  </div>
                )}
                {geometricTrackContext.alignedAheadFacility && (
                  <div className="p-2 rounded bg-slate-900/90 border border-cyan-500/30">
                    <div className="text-[10px] font-mono text-cyan-300 flex items-center gap-1">
                      <Navigation className="w-3 h-3 text-cyan-400 shrink-0" />
                      <span>FACILITY ON CURRENT HEADING</span>
                    </div>
                    <div className="text-xs font-bold text-white mt-0.5 truncate">
                      {geometricTrackContext.alignedAheadFacility.facility.shortName} (
                      {geometricTrackContext.alignedAheadFacility.facility.code})
                    </div>
                    <div className="text-[10px] text-emerald-300 font-mono">
                      {geometricTrackContext.alignedAheadFacility.distNm} NM ahead
                      {geometricTrackContext.alignedAheadFacility.etaMin
                        ? ` · ~${geometricTrackContext.alignedAheadFacility.etaMin}m at ${flight.groundSpeedKts}kt`
                        : ''}
                    </div>
                  </div>
                )}
              </div>
            )}
            <p className="text-slate-300">
              {loadingDossier
                ? 'Checking public callsign route & airframe registry…'
                : 'Route, departure time and arrival time are not supplied by this position feed.'}
            </p>
            {flight.category === 'coastguard_sar' && (
              <p className="text-slate-400">
                Coastguard identity does not confirm an active rescue mission.
              </p>
            )}
          </div>
        )}
      </div>}

      {/* Primary Flight Telemetry Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-2 border-t border-slate-800 pt-3">
        <div>
          <p className="text-slate-400">Reported altitude</p>
          <p className="font-mono text-white">
            {reported(flight.altitudeReported, flight.altitudeFt, ' ft')}
          </p>
          <p className="text-slate-400 mt-1">
            {reported(flight.verticalRateReported, flight.verticalRateFpm, ' fpm')}
          </p>
        </div>
        <div>
          <p className="text-slate-400">Groundspeed</p>
          <p className="font-mono text-white">
            {reported(flight.speedReported, flight.groundSpeedKts, ' kt')}
          </p>
          {flight.tasKts !== undefined && (
            <p className="text-slate-400 mt-1 font-mono text-[11px]">TAS {flight.tasKts} kt</p>
          )}
        </div>
        <div>
          <p className="text-slate-400">Track</p>
          <p className="font-mono text-white">
            {reported(flight.trackReported, flight.trackDeg, '°')}
          </p>
          <p className="text-slate-400 mt-1">Sq {flight.squawk}</p>
        </div>
        <div>
          <p className="text-slate-400">{stalePosition ? 'At report · from ' : 'From '}{activeFacility.code}</p>
          <p className="font-mono text-cyan-300">{flight.distanceFromRefNm} NM</p>
          <p className="text-slate-400 mt-1">
            {flight.bearingFromRefDeg}°
            {!stalePosition && !flight.onGround && flight.speedReported &&
            flight.groundSpeedKts >= 25 &&
            activeFacility.id !== 'map-reference'
              ? ` · ~${Math.max(1, Math.round((flight.distanceFromRefNm / flight.groundSpeedKts) * 60))}m GS`
              : ''}
          </p>
        </div>
      </div>

      {/* Extended Live Mode-S / ADS-B EHS Avionics & Upper-Air Weather Sensor Telemetry */}
      {hasExtendedTelemetry && (
        <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-[10px] font-mono text-cyan-400">
            <span className="flex items-center gap-1 font-semibold">
              <Wind className="w-3 h-3" /> LIVE TRANSPONDER &amp; AVIONICS TELEMETRY (MODE-S / EHS)
            </span>
            {flight.rssiDbfs !== undefined && (
              <span className="text-slate-400">{flight.rssiDbfs} dBFS</span>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-[11px]">
            {(flight.iasKts !== undefined || flight.mach !== undefined) && (
              <div className="p-1.5 rounded bg-slate-900 border border-slate-800/80">
                <div className="text-[10px] text-slate-400 font-sans">Airspeed (IAS / Mach)</div>
                <div className="text-white font-bold">
                  {flight.iasKts !== undefined ? `${flight.iasKts} kt IAS` : '—'}
                  {flight.mach !== undefined ? ` · M${flight.mach}` : ''}
                </div>
              </div>
            )}
            {(flight.navAltitudeMcpFt !== undefined || flight.navQnhHpa !== undefined) && (
              <div className="p-1.5 rounded bg-slate-900 border border-slate-800/80">
                <div className="text-[10px] text-slate-400 font-sans">Autopilot MCP / QNH</div>
                <div className="text-cyan-300 font-bold">
                  {flight.navAltitudeMcpFt !== undefined
                    ? `MCP ${flight.navAltitudeMcpFt.toLocaleString()} ft`
                    : ''}
                  {flight.navAltitudeMcpFt !== undefined && flight.navQnhHpa !== undefined ? ' · ' : ''}
                  {flight.navQnhHpa !== undefined ? `${flight.navQnhHpa} hPa` : ''}
                </div>
              </div>
            )}
            {flight.windSpeedKts !== undefined && flight.windDirDeg !== undefined && (
              <div className="p-1.5 rounded bg-slate-900 border border-slate-800/80">
                <div className="text-[10px] text-slate-400 font-sans">Aircraft-Sensed Wind</div>
                <div className="text-amber-300 font-bold">
                  {String(flight.windDirDeg).padStart(3, '0')}° / {flight.windSpeedKts} kt
                </div>
              </div>
            )}
            {flight.oatC !== undefined && (
              <div className="p-1.5 rounded bg-slate-900 border border-slate-800/80">
                <div className="text-[10px] text-slate-400 font-sans">Upper-Air Temp (OAT)</div>
                <div className="text-sky-300 font-bold">
                  {flight.oatC}°C
                  {flight.tatC !== undefined ? ` (TAT ${flight.tatC}°C)` : ''}
                </div>
              </div>
            )}
            {(flight.magHeadingDeg !== undefined || flight.rollDeg !== undefined) && (
              <div className="p-1.5 rounded bg-slate-900 border border-slate-800/80">
                <div className="text-[10px] text-slate-400 font-sans">Heading &amp; Bank Angle</div>
                <div className="text-white font-bold">
                  {flight.magHeadingDeg !== undefined ? `${flight.magHeadingDeg}°M` : ''}
                  {flight.trueHeadingDeg !== undefined ? ` (${flight.trueHeadingDeg}°T)` : ''}
                  {flight.rollDeg !== undefined ? ` · Roll ${flight.rollDeg}°` : ''}
                </div>
              </div>
            )}
            {flight.altGeomFt !== undefined && (
              <div className="p-1.5 rounded bg-slate-900 border border-slate-800/80">
                <div className="text-[10px] text-slate-400 font-sans">GPS Geometric Alt</div>
                <div className="text-slate-200 font-bold">
                  {flight.altGeomFt.toLocaleString()} ft
                </div>
              </div>
            )}
          </div>
          {flight.navModes && flight.navModes.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 pt-1">
              <span className="text-[10px] font-mono text-slate-400">FMS / AP Modes:</span>
              {flight.navModes.map((mode) => (
                <span
                  key={mode}
                  className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/40 text-cyan-300 font-mono text-[10px] uppercase font-bold"
                >
                  {mode}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      <p className="text-[11px] text-slate-400">
        Source: {flight.provider || 'ADS-B'} ·{' '}
        {flight.observedAt
          ? new Date(flight.observedAt).toLocaleTimeString('en-GB', { timeZone: 'UTC' }) + ' UTC'
          : 'Observation time unavailable'}
        . Live reports expire at 45 seconds. Separate faded movement estimates can continue for up to two minutes; recorded telemetry keeps its original age.
      </p>

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-2 border-t border-slate-800 pt-3">
        <button
          onClick={onToggleAlerts}
          className="min-h-[44px] px-3 py-2 flex gap-1.5 items-center bg-slate-800 rounded-lg cursor-pointer"
        >
          <Bell className="w-3.5 h-3.5" />
          {alertsEnabled ? 'Page alerts on' : 'Page alerts off'}
        </button>
        <button
          onClick={() => playCockpitAlertChime(false)}
          aria-label="Test alert sound"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-800 rounded-lg cursor-pointer"
        >
          <Volume2 className="w-4 h-4" />
        </button>
        <a
          href={getWhatsAppShareUrl(flight, activeFacility.code)}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[44px] px-3 py-2 flex gap-1.5 items-center bg-emerald-800 rounded-lg"
        >
          <Share2 className="w-3.5 h-3.5" />
          Share position
        </a>
        <button
          onClick={copy}
          className="min-h-[44px] px-3 py-2 flex gap-1.5 items-center bg-slate-800 rounded-lg cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>

      <p className="text-[11px] text-slate-400">
        Alerts require this page to remain running. Closed-app push and confirmed take-off alerts
        are not available.
      </p>

      {/* Altitude History Sparkline */}
      <div className="border-t border-slate-800 pt-2">
        <div className="flex justify-between items-center mb-1">
          <span>Observed altitude history — this session</span>
          <button
            onClick={() => onCenterOnFlight(flight)}
            className="min-h-[36px] px-2 text-cyan-300 flex items-center gap-1 cursor-pointer"
          >
            <Compass className="w-3.5 h-3.5" />
            Centre
          </button>
        </div>
        {trail.length > 1 ? (
          <svg viewBox="0 0 280 60" className="w-full h-12 bg-slate-950 rounded">
            <polyline fill="none" stroke="#06b6d4" strokeWidth="2" points={points} />
          </svg>
        ) : (
          <p className="text-slate-400">Waiting for more reported points.</p>
        )}
        <p className="text-[11px] text-slate-500 mt-1">
          {coordinate(flight.lat, true)} · {coordinate(flight.lon, false)}
        </p>
      </div>

      <p className="text-[11px] text-slate-500">
        Altitude is reported by the aircraft. Pressure altitude may be negative; it is not height
        above a rig or ground.
      </p>
      <OperatorStatusLinks />
    </div>
  );
};

