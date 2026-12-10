import type { ViewBounds } from '../utils/trackingRegions';
import { feedCredits } from '../data/feedCredits';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { reported, positionLabel } from '../utils/dataQuality';
import { helicopterMotion } from '../utils/helicopterMotion';
import {
  AircraftTarget,
  AirframePresetId,
  CustomRigOverride,
  FieldOperator,
  FlightOpsMode,
  HelideckWeatherState,
  InstallationOrAirport,
  MultiModelHourEntry,
  SpatialWeatherGridPoint,
  WeatherModelId,
  WeatherOverlayMode,
} from '../types/radar';
import { FIELD_OPERATOR_COLORS } from '../data/installationsAndAirports';
import { describeTurnback } from '../utils/turnbackDetection';
import {
  AIRFRAME_PRESETS,
  RainViewerRadarFrame,
  WEATHER_MODELS_META,
  evaluateCorridorLightningBypass,
  fetchRainViewerRadarFrames,
  interpolateSpotWeatherAtLatLon,
  SHORE_ASSET_TYPES,
} from '../services/multiModelWeatherService';
import {
  buildContextAwareSevenDaySummaries,
  evaluateFacilityHour,
} from '../utils/solarAndMetUtils';
import { WeatherStreamlineCanvas } from './WeatherStreamlineCanvas';
import { SimpleFlightAnswer } from './SimpleFlightAnswer';
import {
  fetchOffshoreBuoyStations,
  OffshoreBuoyStation,
} from '../services/offshoreBuoyService';
import {
  fetchNearbyVessels,
  NearbyVessel,
} from '../services/vesselService';
import {
  LiveLightningStrike,
  subscribeLiveNorthSeaLightning,
} from '../services/lightningService';
import { buildMarineTrafficUrl } from '../services/rigPositionService';
import { calculateDistanceNm } from '../data/aircraftDecoder';
import { LAST_SEEN_LIMIT_MS, reportAge } from '../utils/aircraftMemory';
import type { PublishedRouteGuide } from '../utils/flightBoardMatch';
import { nonOverlappingFacilityLabels } from '../utils/installationFilter';
import { weatherSignalPresentation, observedLightningPresentation, WEATHER_SIGNAL_STYLES } from '../utils/weatherSignals';
import { WeatherSignalLegend } from './WeatherSignalLegend';
import {
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  CloudRainWind,
  Compass,
  Crosshair,
  Eye,
  EyeOff,
  Globe,
  Layers,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  Star,
  X,
  Zap,
} from 'lucide-react';

const escapeHtml = (s: string) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)
  );

interface RadarMapProps {
  showPlaces: boolean;
  onTogglePlaces: () => void;
  controlsHidden: boolean;
  onToggleControls: () => void;
  flights: AircraftTarget[];
  lastSeenFlights?: AircraftTarget[];
  motionReports?: AircraftTarget[];
  landingSites?: InstallationOrAirport[];
  showMotionEstimates: boolean;
  onToggleMotionEstimates: () => void;
  groundReports?: AircraftTarget[];
  compactCrewMap?: boolean;
  isVisible?: boolean;
  installations: InstallationOrAirport[];
  favoriteFacilityIds: string[];
  installationFilterControl: React.ReactNode;
  selectedFlight: AircraftTarget | null;
  flightDetailsOpen?: boolean;
  publishedRoute?: PublishedRouteGuide | null;
  onSelectFlight: (flight: AircraftTarget) => void;
  activeFacility: InstallationOrAirport;
  onSelectFacility: (facility: InstallationOrAirport) => void;
  pinnedFlightHex: string | null;
  showRangeRings: boolean;
  onToggleRangeRings: () => void;
  showFacilityLabels: boolean;
  onToggleFacilityLabels: () => void;
  onUseMyGps: () => void;
  mapViewTarget: { lat: number; lon: number; zoom: number; seq: number };
  onMapCenterChanged: (lat: number, lon: number, bounds?: ViewBounds) => void;
  isFavoriteFacility: boolean;
  onToggleFavoriteFacility: (id: string) => void;
  singleRigFocus: boolean;
  onToggleSingleRigFocus: () => void;
  weather: HelideckWeatherState | null;
  onOpenDirectory: () => void;
  onOpenWeather: () => void;
  weatherOverlayMode: WeatherOverlayMode;
  onChangeWeatherOverlayMode: (mode: WeatherOverlayMode) => void;
  weatherModelId: WeatherModelId;
  onChangeWeatherModelId: (model: WeatherModelId) => void;
  airframePresetId: AirframePresetId;
  onChangeAirframePresetId: (preset: AirframePresetId) => void;
  spatialGrid: SpatialWeatherGridPoint[];
  hourlyForecast: MultiModelHourEntry[];
  selectedHourIdx: number;
  onChangeSelectedHourIdx: (idx: number) => void;
  flightOpsMode: FlightOpsMode;
  customOverride?: CustomRigOverride | null;
  viewMode?: 'simple' | 'detailed';
  onChangeViewMode?: (mode: 'simple' | 'detailed') => void;
  /** Shore base chosen in the weather panel (overrides the rig's default base). */
  shoreBaseFacility?: InstallationOrAirport;
  /** Model samples along the direct track and both detours (see fetchCorridorTrackSamples). */
  corridorRouteSamples?: SpatialWeatherGridPoint[];
  onLockMapSpot?: (lat: number, lon: number) => void;
}

type MapStyleMode = 'dark_radar' | 'daylight_osm' | 'satellite' | 'nautical_ocean';

const NM_TO_METERS = 1852;

function createAircraftIconHtml(
  flight: AircraftTarget,
  isSelected: boolean,
  isPinned: boolean,
  currentZoom: number,
  showAllLabels: boolean
): string {
  const isSar = flight.category === 'coastguard_sar';
  const isHeli = flight.isRotary ?? (flight.category === 'offshore_heli' || isSar);

  const color = isSelected
    ? '#ffffff'
    : isPinned
    ? '#f59e0b'
    : isSar
    ? '#f97316'
    : isHeli
    ? '#06b6d4'
    : '#eab308';

  const glow = isSelected
    ? 'drop-shadow(0 0 8px rgba(255,255,255,0.95))'
    : isPinned
    ? 'drop-shadow(0 0 7px rgba(245,158,11,0.9))'
    : isSar
    ? 'drop-shadow(0 0 6px rgba(249,115,22,0.85))'
    : 'drop-shadow(0 2px 4px rgba(0,0,0,0.85))';

  const iconSize = isSelected || isPinned ? 30 : currentZoom >= 8 ? 26 : 22;

  const svg = isHeli
    ? `<svg width="${iconSize}" height="${iconSize}" viewBox="0 0 32 32" style="transform: rotate(${flight.trackDeg}deg); filter: ${glow};">
        <circle cx="16" cy="14" r="10" fill="none" stroke="${color}" stroke-width="1.3" stroke-dasharray="3 2" opacity="0.7"/>
        <path d="M16 5 C18.2 8 18.5 13 18 18 L17 25 L20 27 L12 27 L15 25 L14 18 C13.5 13 13.8 8 16 5 Z" fill="${color}" stroke="#07090e" stroke-width="1.1"/>
        <line x1="6" y1="14" x2="26" y2="14" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
        <line x1="16" y1="4" x2="16" y2="24" stroke="${color}" stroke-width="2" stroke-linecap="round"/>
      </svg>`
    : `<svg width="${iconSize - 2}" height="${iconSize - 2}" viewBox="0 0 32 32" style="transform: rotate(${flight.trackDeg}deg); filter: ${glow};">
        <path d="M16 3 L18 11 L28 16 L28 18.5 L18 15.5 L17.5 24 L22 27 L22 28.5 L16 27 L10 28.5 L10 27 L14.5 24 L14 15.5 L4 18.5 L4 16 L14 11 Z" fill="${color}" stroke="#07090e" stroke-width="1"/>
      </svg>`;

  const shouldShowLabel =
    isSelected ||
    isPinned ||
    isSar ||
    !!flight.turnback ||
    (isHeli && currentZoom >= 7) ||
    (showAllLabels && currentZoom >= 8);

  const labelBg = isSelected
    ? 'background:#06b6d4;color:#07090e;font-weight:700;'
    : isPinned
    ? 'background:#f59e0b;color:#07090e;font-weight:700;'
    : isSar
    ? 'background:rgba(154,52,18,0.92);color:#ffedd5;border:1px solid #f97316;'
    : 'background:rgba(15,23,42,0.88);color:#e2e8f0;border:1px solid rgba(51,65,85,0.85);';

  const labelHtml = shouldShowLabel
    ? `<div style="margin-top:1px;padding:1px 4px;border-radius:3px;font-family:'JetBrains Mono',monospace;font-size:10px;line-height:1.2;white-space:nowrap;${labelBg}">
        ${escapeHtml(flight.callsign)} · ${escapeHtml(flight.typeCode)}
      </div>`
    : '';

  // Return-to-base badge: always shown, at every zoom, so a turnback stands out on the map.
  const rtbHtml = flight.turnback
    ? `<div style="margin-bottom:1px;padding:1px 5px;border-radius:3px;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:800;line-height:1.25;white-space:nowrap;letter-spacing:0.04em;background:#dc2626;color:#fff;border:1px solid #fecaca;box-shadow:0 0 6px rgba(220,38,38,0.8);">
        RTB${flight.turnback.status === 'landed' ? ' · BACK' : ' → ' + escapeHtml(flight.turnback.baseCode)}
      </div>`
    : '';

  return `
    <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;">
      ${rtbHtml}
      ${flight.trackReported === false ? `<svg width="22" height="22"><circle cx="11" cy="11" r="6" fill="${color}" /></svg>` : svg}
      ${labelHtml}
    </div>
  `;
}

function createFacilityIconHtml(
  fac: InstallationOrAirport,
  isActive: boolean,
  showLabel: boolean,
  currentZoom: number
): string {
  const color = FIELD_OPERATOR_COLORS[fac.fieldOperator as FieldOperator] || '#06b6d4';
  const isFpso = fac.assetType === 'FPSO';
  const isAirport =
    fac.assetType === 'UK Airport' ||
    fac.assetType === 'Shore Heliport' ||
    fac.assetType === 'SAR Base' ||
    fac.assetType === 'Norwegian Hub';

  const ringBorder = isActive ? '2px solid #ffffff' : `1.5px solid ${color}`;
  const size = isActive ? 15 : 11;

  const shapeHtml =
    fac.assetType === 'GPS location' || fac.assetType === 'Custom location'
      ? `<div style="width:14px;height:14px;border-radius:50%;background:#38bdf8;border:3px solid white;box-shadow:0 0 0 6px rgba(56,189,248,0.2);"></div>`
      : isFpso
      ? `<div style="width:${size + 6}px;height:${size - 2}px;background:${color};border:${ringBorder};border-radius:6px;box-shadow:0 0 8px rgba(0,0,0,0.9);"></div>`
      : isAirport
      ? `<div style="width:${size + 3}px;height:${size + 3}px;background:#0f172a;border:2px solid ${color};border-radius:3px;display:flex;align-items:center;justify-content:center;font-family:'JetBrains Mono',monospace;font-size:8px;font-weight:700;color:${color};">H</div>`
      : `<div style="width:${size}px;height:${size}px;background:${color};border:${ringBorder};transform:rotate(45deg);box-shadow:0 0 8px rgba(0,0,0,0.9);"></div>`;

  const shouldRenderLabel = isActive || (showLabel && currentZoom >= 7);

  const labelHtml = shouldRenderLabel
    ? `<div class="cc-facility-label" style="margin-top:5px;padding:2px 5px;border-radius:4px;background:rgba(7,9,14,0.9);color:${
        isActive ? '#ffffff' : '#cbd5e1'
      };border:1px solid ${
        isActive ? '#06b6d4' : 'rgba(30,41,59,0.9)'
      };font-family:var(--font-sans);font-size:${isActive ? '12' : '11'}px;white-space:nowrap;font-weight:${
        isActive ? '600' : '500'
      };">
        ${escapeHtml(fac.shortName)}
      </div>`
    : '';

  return `
    <div class="cc-facility-marker" data-facility-id="${escapeHtml(fac.id)}" style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;">
      ${shapeHtml}
      ${labelHtml}
    </div>
  `;
}

const isNarrowViewport = (): boolean =>
  typeof window !== 'undefined' && window.innerWidth < 1024;

const readStoredFlag = (key: string, fallback: boolean): boolean => {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : raw === 'true';
  } catch {
    return fallback;
  }
};

const writeStoredFlag = (key: string, value: boolean): void => {
  try {
    localStorage.setItem(key, String(value));
  } catch {
    /* storage unavailable (private mode) – keep in-memory state only */
  }
};

export const RadarMap: React.FC<RadarMapProps> = ({
  showPlaces, onTogglePlaces, controlsHidden: boxesHidden, onToggleControls,
  flights,
  lastSeenFlights = [],
  motionReports,
  landingSites,
  showMotionEstimates,
  onToggleMotionEstimates,
  groundReports = [],
  compactCrewMap = false,
  isVisible = true,
  installations,
  favoriteFacilityIds,
  installationFilterControl,
  selectedFlight,
  flightDetailsOpen = false,
  publishedRoute,
  onSelectFlight,
  activeFacility,
  onSelectFacility,
  pinnedFlightHex,
  showRangeRings,
  onToggleRangeRings,
  showFacilityLabels,
  onToggleFacilityLabels,
  onUseMyGps,
  mapViewTarget,
  onMapCenterChanged,
  isFavoriteFacility,
  onToggleFavoriteFacility,
  singleRigFocus,
  onToggleSingleRigFocus,
  weather,
  onOpenDirectory,
  onOpenWeather,
  weatherOverlayMode,
  onChangeWeatherOverlayMode,
  weatherModelId,
  onChangeWeatherModelId,
  airframePresetId,
  onChangeAirframePresetId,
  spatialGrid,
  hourlyForecast,
  selectedHourIdx,
  onChangeSelectedHourIdx,
  flightOpsMode,
  customOverride,
  viewMode = 'simple',
  onChangeViewMode,
  shoreBaseFacility: shoreBaseFacilityProp,
  corridorRouteSamples,
  onLockMapSpot,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [mapInstance, setMapInstance] = useState<L.Map | null>(null);
  const baseTileLayerRef = useRef<L.TileLayer | null>(null);
  const rainTileLayerRef = useRef<L.TileLayer | null>(null);
  const aircraftAttributionRef = useRef<string>('');
  const aircraftLayerRef = useRef<L.LayerGroup | null>(null);
  const facilityLayerRef = useRef<L.LayerGroup | null>(null);
  const ringsLayerRef = useRef<L.LayerGroup | null>(null);
  const trailLayerRef = useRef<L.LayerGroup | null>(null);
  const buoysLayerRef = useRef<L.LayerGroup | null>(null);
  const vesselsLayerRef = useRef<L.LayerGroup | null>(null);
  const lightningLayerRef = useRef<L.LayerGroup | null>(null);

  const [mapStyle, setMapStyle] = useState<MapStyleMode>('dark_radar');
  const [showLastSeen, setShowLastSeen] = useState(false);
  const motionMarkers = useRef(new Map<string, { marker: L.Marker; origin: L.CircleMarker; line: L.Polyline; flight: AircraftTarget; html: string }>());
  const motionEstimates = useMemo(() => {
    const estimates = new Map<string, { flight: AircraftTarget; estimate: NonNullable<ReturnType<typeof helicopterMotion>> }>();
    if (showMotionEstimates) for (const flight of motionReports ?? [...flights, ...lastSeenFlights]) {
      const estimate = helicopterMotion(flight, landingSites ?? installations, Date.now(), selectedFlight?.hex === flight.hex ? publishedRoute : null);
      if (estimate) estimates.set(flight.hex, { flight, estimate });
    }
    return estimates;
  }, [flights, lastSeenFlights, motionReports, landingSites, installations, selectedFlight, publishedRoute, showMotionEstimates]);
  const retainedMarkers = useRef(new Map<string, L.CircleMarker>());
  const [mobileDockOpen, setMobileDockOpen] = useState<boolean>(false);
  // Floating map cards can be folded into small chips so they never pile up over the map on phones.
  // "Hide boxes" clean-map mode: hides every floating card, the weather dock and the side buttons in one tap.
  // A shared rig link (?rig=) always opens on the rig card's answer, not a folded chip
  const [rigCardCollapsed, setRigCardCollapsed] = useState<boolean>(() => {
    if (compactCrewMap) return true;
    try {
      if (new URLSearchParams(window.location.search).has('rig')) return false;
    } catch {
      // ignore URL errors
    }
    return readStoredFlag('choppercheck_rig_card_collapsed', false);
  });
  const [lightningKeyCollapsed, setLightningKeyCollapsed] = useState<boolean>(() =>
    readStoredFlag('choppercheck_lightning_key_collapsed', isNarrowViewport())
  );
  useEffect(() => writeStoredFlag('choppercheck_rig_card_collapsed', rigCardCollapsed), [rigCardCollapsed]);
  useEffect(
    () => writeStoredFlag('choppercheck_lightning_key_collapsed', lightningKeyCollapsed),
    [lightningKeyCollapsed]
  );
  const [showRainRadar, setShowRainRadar] = useState<boolean>(false);
  const [rainFrames, setRainFrames] = useState<RainViewerRadarFrame[]>([]);
  const [rainFrameIdx, setRainFrameIdx] = useState<number>(0);
  const [rainLoopPlaying, setRainLoopPlaying] = useState<boolean>(true);
  const [showLiveLightning, setShowLiveLightning] = useState<boolean>(false);
  const [liveStrikes, setLiveStrikes] = useState<LiveLightningStrike[]>([]);
  const [lightningStatus, setLightningStatus] = useState<'idle' | 'connecting' | 'live' | 'offline'>('idle');
  const [showBuoys, setShowBuoys] = useState<boolean>(false);
  const [buoyStations, setBuoyStations] = useState<OffshoreBuoyStation[]>([]);
  const [buoysLoading, setBuoysLoading] = useState<boolean>(false);
  const [showNearbyVessels, setShowNearbyVessels] = useState<boolean>(false);
  const [nearbyVessels, setNearbyVessels] = useState<NearbyVessel[]>([]);
  const [vesselsLoading, setVesselsLoading] = useState<boolean>(false);
  const [vesselsConfigured, setVesselsConfigured] = useState<boolean | null>(null);
  const [currentZoom, setCurrentZoom] = useState<number>(mapViewTarget.zoom);
  const [labelViewRevision, setLabelViewRevision] = useState(0);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lon: number }>({
    lat: activeFacility.lat,
    lon: activeFacility.lon,
  });
  // The spot the user last clicked. The pin button uses this, not the hover position, because moving the
  // mouse to the button would otherwise drag the "spot" to the map edge next to it.
  const [clickedSpot, setClickedSpot] = useState<{ lat: number; lon: number } | null>(null);
  const fmtLatLon = (lat: number, lon: number) =>
    `${Math.abs(lat).toFixed(2)}°${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(2)}°${lon < 0 ? 'W' : 'E'}`;

  const isFpso = activeFacility.assetType === 'FPSO' || activeFacility.assetType === 'Semi-Sub';
  const isSemiSub = activeFacility.assetType === 'Semi-Sub';
  const activePreset = AIRFRAME_PRESETS[airframePresetId];
  const daySummaries = useMemo(
    () =>
      buildContextAwareSevenDaySummaries(
        hourlyForecast,
        weatherModelId,
        activePreset,
        isFpso,
        flightOpsMode,
        customOverride,
        isSemiSub
      ),
    [hourlyForecast, weatherModelId, activePreset, isFpso, flightOpsMode, customOverride, isSemiSub]
  );
  const activeHour = hourlyForecast[selectedHourIdx] || hourlyForecast[0];
  const activeHourSnap = activeHour?.models[weatherModelId];
  // Same evaluation as the weather panel (limits + deck motion estimate), so the card and panel agree
  const activeHourEval = useMemo(() => {
    if (!activeHour || !activeHourSnap) return null;
    return evaluateFacilityHour({
      snap: activeHourSnap,
      hour: activeHour,
      isNight: Boolean(activeHour.isNight),
      isFpso,
      isSemiSub,
      preset: activePreset,
      flightOpsMode,
      customOverride,
    });
  }, [activeHour, activeHourSnap, isFpso, isSemiSub, activePreset, flightOpsMode, customOverride]);

  // Live Ventusky-style spot-check readout at cursor / tap coordinate
  const spotWeather = useMemo(
    () =>
      interpolateSpotWeatherAtLatLon(
        cursorCoords.lat,
        cursorCoords.lon,
        spatialGrid,
        activePreset
      ),
    [cursorCoords.lat, cursorCoords.lon, spatialGrid, activePreset]
  );

  // Use the shore base chosen in the weather panel when given, else the rig's default base
  const shoreBaseFacility = useMemo(
    () =>
      shoreBaseFacilityProp ||
      installations.find((x) => x.code === activeFacility.primaryShoreBase) ||
      installations.find((x) => x.code === 'EGPD') ||
      activeFacility,
    [shoreBaseFacilityProp, installations, activeFacility]
  );

  const corridorBypass = useMemo(
    () =>
      evaluateCorridorLightningBypass(
        shoreBaseFacility,
        activeFacility,
        spatialGrid,
        activePreset,
        corridorRouteSamples
      ),
    [shoreBaseFacility, activeFacility, spatialGrid, activePreset, corridorRouteSamples]
  );

  // Initialize Leaflet Map once with key-free OpenStreetMap / Esri tiles
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [mapViewTarget.lat, mapViewTarget.lon],
      zoom: mapViewTarget.zoom,
      zoomControl: false,
      attributionControl: true,
    });

    const initialLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
      className: 'radar-dark-tiles',
    }).addTo(map);

    baseTileLayerRef.current = initialLayer;
    ringsLayerRef.current = L.layerGroup().addTo(map);
    trailLayerRef.current = L.layerGroup().addTo(map);
    buoysLayerRef.current = L.layerGroup().addTo(map);
    vesselsLayerRef.current = L.layerGroup().addTo(map);
    lightningLayerRef.current = L.layerGroup().addTo(map);
    facilityLayerRef.current = L.layerGroup().addTo(map);
    aircraftLayerRef.current = L.layerGroup().addTo(map);

    map.on('mousemove', (e: L.LeafletMouseEvent) => {
      setCursorCoords({
        lat: Number(e.latlng.lat.toFixed(4)),
        lon: Number(e.latlng.lng.toFixed(4)),
      });
    });

    map.on('click', (e: L.LeafletMouseEvent) => {
      const spot = {
        lat: Number(e.latlng.lat.toFixed(4)),
        lon: Number(e.latlng.lng.toFixed(4)),
      };
      setCursorCoords(spot);
      setClickedSpot(spot);
    });

    map.on('zoomend', () => {
      setCurrentZoom(map.getZoom());
    });

    const updateView = () => {
      const c = map.getCenter();
      const b = map.getBounds();
      setCurrentZoom(map.getZoom());
      setLabelViewRevision(revision => revision + 1);
      onMapCenterChanged(c.lat, c.lng, {
        south: b.getSouth(),
        north: b.getNorth(),
        west: b.getWest(),
        east: b.getEast(),
      });
    };

    map.on('moveend', updateView);
    map.on('resize', updateView);
    updateView();

    mapRef.current = map;
    setMapInstance(map);

    return () => {
      map.remove();
      mapRef.current = null;
      setMapInstance(null);
    };
  }, []);

  // Keep source and data-licence attribution attached to the displayed aircraft.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const displayed = [...flights, ...groundReports, ...(showLastSeen ? lastSeenFlights : []), ...[...motionEstimates.values()].map(m => m.flight)];
    const credits = feedCredits([...new Set(displayed.map((f) => f.provider).filter(Boolean))].join(' + '));
    const positionNotice = credits.length
      ? 'Aircraft: ' + credits.map((c) => `<a href="${c.url}" target="_blank" rel="noopener">${c.name}</a>` +
          (c.licence ? ` · <a href="${c.licence.url}" target="_blank" rel="noopener">${c.licence.name}</a>` : '') +
          (c.citation ? ` · <a href="${c.citation.url}" target="_blank" rel="noopener">${c.citation.name}</a>` : '')).join(' + ')
      : '';
    const identityNotice = displayed.some(f => f.identityReference?.sourceName.startsWith('Mictronics'))
      ? 'Aircraft identities: <a href="https://github.com/Mictronics/aircraft-database" target="_blank" rel="noopener">Mictronics</a> · <a href="/aircraft-directory/LICENSE.txt" target="_blank" rel="noopener">ODC-By</a>' : '';
    const notice = [positionNotice, identityNotice].filter(Boolean).join(' · ');
    if (notice === aircraftAttributionRef.current) return;
    if (aircraftAttributionRef.current)
      map.attributionControl.removeAttribution(aircraftAttributionRef.current);
    if (notice) map.attributionControl.addAttribution(notice);
    aircraftAttributionRef.current = notice;
  }, [flights, lastSeenFlights, groundReports, showLastSeen, motionEstimates]);

  // Switch Map Tile Layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (baseTileLayerRef.current) {
      map.removeLayer(baseTileLayerRef.current);
    }

    let newTileLayer: L.TileLayer;
    if (mapStyle === 'dark_radar') {
      newTileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
        className: 'radar-dark-tiles',
      });
    } else if (mapStyle === 'daylight_osm') {
      newTileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      });
    } else if (mapStyle === 'satellite') {
      newTileLayer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri, Maxar, Earthstar Geographics',
          maxZoom: 18,
        }
      );
    } else {
      newTileLayer = L.tileLayer(
        'https://server.arcgisonline.com/ArcGIS/rest/services/Ocean/World_Ocean_Base/MapServer/tile/{z}/{y}/{x}',
        {
          attribution: '&copy; Esri, GEBCO, NOAA',
          maxZoom: 16,
        }
      );
    }

    newTileLayer.addTo(map);
    newTileLayer.bringToBack();
    baseTileLayerRef.current = newTileLayer;
  }, [mapStyle]);

  // Fetch & Animate Live RainViewer Precipitation Radar Overlay (6 frames / ~60m loop)
  useEffect(() => {
    if (!showRainRadar) {
      if (rainTileLayerRef.current && mapRef.current) {
        mapRef.current.removeLayer(rainTileLayerRef.current);
        rainTileLayerRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const loadFrames = async () => {
      const frames = await fetchRainViewerRadarFrames();
      if (!cancelled && frames.length > 0) {
        setRainFrames(frames);
        setRainFrameIdx(frames.length - 1);
      }
    };
    void loadFrames();
    const timer = setInterval(() => void loadFrames(), 5 * 60 * 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [showRainRadar]);

  useEffect(() => {
    if (!showRainRadar || !rainLoopPlaying || rainFrames.length <= 1) return;
    const anim = setInterval(() => {
      setRainFrameIdx((prev) => (prev + 1) % rainFrames.length);
    }, 950);
    return () => clearInterval(anim);
  }, [showRainRadar, rainLoopPlaying, rainFrames.length]);

  const activeRainFrame =
    rainFrames[rainFrameIdx] || rainFrames[rainFrames.length - 1] || null;

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!showRainRadar || !activeRainFrame) {
      if (rainTileLayerRef.current) {
        map.removeLayer(rainTileLayerRef.current);
        rainTileLayerRef.current = null;
      }
      return;
    }
    if (!rainTileLayerRef.current) {
      const layer = L.tileLayer(activeRainFrame.tileUrlTemplate, {
        attribution:
          'Rain: <a href="https://www.rainviewer.com/" target="_blank" rel="noopener">RainViewer</a>',
        maxNativeZoom: 7,
        maxZoom: 18,
        opacity: 0.65,
        zIndex: 250,
      });
      layer.addTo(map);
      rainTileLayerRef.current = layer;
    } else {
      rainTileLayerRef.current.setUrl(activeRainFrame.tileUrlTemplate);
    }
  }, [showRainRadar, activeRainFrame, mapInstance]);

  // Pan/zoom when mapViewTarget.seq updates
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    // Leaflet flyTo divides by the viewport size. A mounted, hidden weather-map has size zero.
    if (!isVisible) { map.stop(); return; }
    if (!containerRef.current?.clientWidth || !containerRef.current?.clientHeight) return;
    map.invalidateSize();
    if (mapViewTarget.seq <= 1) return;
    // Keep the selected report above the mobile details sheet instead of behind it.
    let focus = L.latLng(mapViewTarget.lat, mapViewTarget.lon);
    if (selectedFlight && flightDetailsOpen) {
      const sheet = document.querySelector('[data-flight-sheet]')?.getBoundingClientRect();
      const bounds = containerRef.current.getBoundingClientRect();
      if (window.innerWidth < 1024) {
        const targetY = Math.max(45, Math.min(map.getSize().y * 0.22, (sheet?.top ?? window.innerHeight * 0.42) - bounds.top - 48));
        focus = map.unproject(map.project(focus, mapViewTarget.zoom).add([0, map.getSize().y / 2 - targetY]), mapViewTarget.zoom);
      } else if (sheet && sheet.right < bounds.right - 64) {
        const targetX = (sheet.right - bounds.left + map.getSize().x - 64) / 2;
        focus = map.unproject(map.project(focus, mapViewTarget.zoom).add([map.getSize().x / 2 - targetX, 0]), mapViewTarget.zoom);
      }
    }
    map.flyTo(focus, mapViewTarget.zoom, {
      duration: 0.7,
    });
  }, [mapViewTarget.seq, isVisible]);

  useEffect(() => {
    if (!mapInstance) return;
    for (const ref of [facilityLayerRef, ringsLayerRef, buoysLayerRef, vesselsLayerRef, lightningLayerRef]) {
      const layer = ref.current;
      if (!layer) continue;
      if (showPlaces) layer.addTo(mapInstance);
      else mapInstance.removeLayer(layer);
    }
  }, [showPlaces, mapInstance]);

  // Draw Concentric Helideck Range Rings (5 NM, 10 NM, 25 NM) around activeFacility
  useEffect(() => {
    const group = ringsLayerRef.current;
    if (!group) return;
    group.clearLayers();

    if (!showRangeRings || activeFacility.id === 'map-reference') return;

    const rings = [
      { nm: 5, color: '#10b981', dash: '4 4', label: '5 NM' },
      { nm: 10, color: '#06b6d4', dash: '6 4', label: '10 NM' },
      { nm: 25, color: '#38bdf8', dash: '8 6', label: '25 NM' },
    ];

    rings.forEach((ring) => {
      L.circle([activeFacility.lat, activeFacility.lon], {
        radius: ring.nm * NM_TO_METERS,
        color: ring.color,
        weight: 1.4,
        opacity: 0.75,
        fillOpacity: ring.nm === 5 ? 0.06 : 0.01,
        dashArray: ring.dash,
        interactive: false,
      }).addTo(group);

      const labelLat = activeFacility.lat + (ring.nm * 1.852) / 111.32;
      L.marker([labelLat, activeFacility.lon], {
        interactive: false,
        icon: L.divIcon({
          className: '',
          html: `<div style="transform:translate(-50%,-50%);padding:1px 5px;background:rgba(7,9,14,0.88);border:1px solid ${ring.color};border-radius:2px;font-family:'JetBrains Mono',monospace;font-size:9px;color:${ring.color};white-space:nowrap;">${ring.label}</div>`,
        }),
      }).addTo(group);
    });
  }, [activeFacility, showRangeRings]);

  // Render Platforms, FPSOs, SAR Bases & UK Airports
  useEffect(() => {
    const group = facilityLayerRef.current;
    const map = mapInstance;
    if (!group || !map) return;
    group.clearLayers();

    const viewport = map.getSize();
    const labelIds = nonOverlappingFacilityLabels(installations.flatMap(facility => {
      const point = map.latLngToContainerPoint([facility.lat, facility.lon]);
      if (point.x < 0 || point.y < 0 || point.x > viewport.x || point.y > viewport.y) return [];
      const selected = facility.id === activeFacility.id;
      if (!selected && (!showFacilityLabels || currentZoom < 7)) return [];
      return [{ id: facility.id, x: point.x, y: point.y,
        width: facility.shortName.length * (selected ? 7.5 : 6.7) + 22,
        priority: selected ? 1000 : favoriteFacilityIds.includes(facility.id) ? 100 : 0 }];
    }));

    installations.forEach((fac) => {
      const isActive = fac.id === activeFacility.id;
      const marker = L.marker([fac.lat, fac.lon], {
        title: fac.shortName + ' · ' + fac.assetType,
        icon: L.divIcon({
          className: '',
          html: createFacilityIconHtml(fac, isActive, labelIds.has(fac.id), currentZoom),
          iconSize: [0, 0],
        }),
        zIndexOffset: isActive ? 600 : 100,
      });

      marker.bindTooltip(
        escapeHtml(
          fac.shortName + ' (' + fac.code + ') · ' + fac.fieldOperator + ' · ' + fac.assetType
        ),
        {
          direction: 'top',
          offset: [0, -8],
          className: 'radar-hover-tooltip',
        }
      );

      marker.on('click', () => {
        onSelectFacility(fac);
      });

      marker.addTo(group);
    });
  }, [installations, activeFacility, favoriteFacilityIds, showFacilityLabels, currentZoom, labelViewRevision, mapInstance, onSelectFacility]);

  // Render Selected Flight Trail
  useEffect(() => {
    const group = trailLayerRef.current;
    if (!group) return;
    group.clearLayers();

    if (!selectedFlight) return;

    if (selectedFlight.trail && selectedFlight.trail.length > 1) {
      const coords = selectedFlight.trail.map((p) => [p.lat, p.lon] as [number, number]);
      L.polyline(coords, {
        color: '#06b6d4',
        weight: 3,
        opacity: 0.95,
      }).addTo(group);
    }
    if (publishedRoute) {
      if (publishedRoute.reportAgeSeconds > 45 && !motionEstimates.has(selectedFlight.hex)) L.circleMarker([publishedRoute.from.lat, publishedRoute.from.lon], {
        radius: 5, color: '#a8b0bf', fillOpacity: 0.25,
      }).bindTooltip(`Last real report · ${Math.floor(publishedRoute.reportAgeSeconds)}s ago`, { className: 'radar-hover-tooltip' }).addTo(group);
      L.polyline([[publishedRoute.from.lat, publishedRoute.from.lon], [publishedRoute.destination.lat, publishedRoute.destination.lon]], {
        color: '#fbbf24', weight: 2, dashArray: '7 8', opacity: 0.6,
      }).bindTooltip('Published route guide; not an observed flight path', { className: 'radar-hover-tooltip' }).addTo(group);
      if (showMotionEstimates && publishedRoute.estimated && !motionEstimates.has(selectedFlight.hex)) {
        L.circleMarker([publishedRoute.estimated.lat, publishedRoute.estimated.lon], {
          radius: 9, color: '#fbbf24', dashArray: '3 3', fillOpacity: 0.08, weight: 2,
        }).bindTooltip(`ESTIMATE · last real report ${Math.floor(publishedRoute.reportAgeSeconds)}s ago${mapRef.current && mapRef.current.getSize().x >= 600 ? ' · ' + escapeHtml(publishedRoute.basis) : ''}`, {
          permanent: true, direction: 'top', offset: [0,-8], className: 'radar-hover-tooltip',
        }).addTo(group);
      }
    }
  }, [selectedFlight, publishedRoute, motionEstimates, showMotionEstimates]);

  // Render Live Helicopters and Aircraft.
  // Markers are kept and updated in place (keyed by hex) rather than cleared and rebuilt on every
  // 2-second position update: rebuilding swapped the icon under a finger mid-tap, so taps on an
  // aircraft were often lost and its details card never opened.
  const aircraftMarkersRef = useRef<
    Map<string, { marker: L.Marker; html: string; tooltip: string; flight: AircraftTarget }>
  >(new Map());
  const onSelectFlightRef = useRef(onSelectFlight);
  onSelectFlightRef.current = onSelectFlight;

  // Separate display overlays: never write these coordinates into a flight or its history.
  useEffect(() => {
    if (!mapInstance) return;
    const wanted = new Set<string>();
    for (const [hex, { flight, estimate }] of motionEstimates) {
      wanted.add(hex);
      const seconds = Math.floor(estimate.ageSeconds);
      const label = `EST · ${flight.callsign} · ${seconds}s`;
      const html = `<div data-estimated-hex="${escapeHtml(hex)}" style="display:flex;width:max-content;flex-direction:column;align-items:center;transform:translate(-50%,-50%);cursor:pointer;color:#fbbf24;">
        <svg width="28" height="28" viewBox="0 0 32 32" style="transform:rotate(${flight.trackDeg}deg)">
          <circle cx="16" cy="14" r="11" fill="none" stroke="currentColor" stroke-dasharray="3 3"/>
          <path d="M16 5 C18.2 8 18.5 13 18 18 L17 25 L20 27 L12 27 L15 25 L14 18 C13.5 13 13.8 8 16 5 Z" fill="currentColor" stroke="#07090e"/>
          <path d="M6 14H26M16 4V24" stroke="currentColor" stroke-width="2"/>
        </svg><span style="padding:2px 4px;border:1px dashed #b45309;border-radius:4px;background:#1c1917;font:10px monospace;white-space:nowrap">${escapeHtml(label)}</span></div>`;
      const tooltip = `${escapeHtml(flight.callsign)} · ESTIMATED movement<br>Last real report ${seconds}s ago · ${escapeHtml(flight.provider ?? 'ADS-B')}<br>Uses ${escapeHtml(estimate.basis)}; reliability decreases with age.`;
      const origin: L.LatLngExpression = [estimate.from.lat, estimate.from.lon], predicted: L.LatLngExpression = [estimate.lat, estimate.lon];
      let entry = motionMarkers.current.get(hex);
      if (!entry) {
        const marker = L.marker(predicted, { title: label, icon: L.divIcon({ className: '', html, iconSize: [0,0] }), zIndexOffset: 850 })
          .bindTooltip(tooltip, { className: 'radar-hover-tooltip', direction: 'top', offset: [0,-16] }).addTo(mapInstance);
        entry = { marker, origin: L.circleMarker(origin, { radius: 4, color: '#cbd5e1', fillOpacity: 0.4, weight: 1 })
          .bindTooltip(`Last received position · ${seconds}s ago`, { className: 'radar-hover-tooltip' }).addTo(mapInstance),
          line: L.polyline([origin,predicted], { color: '#fbbf24', weight: 1, dashArray: '3 6', opacity: 0.4 }).addTo(mapInstance), flight, html };
        const owned = entry; marker.on('click', () => onSelectFlightRef.current(owned.flight));
        entry.origin.on('click', () => onSelectFlightRef.current(owned.flight));
        motionMarkers.current.set(hex, entry);
      }
      entry.flight = flight; entry.marker.setLatLng(predicted); entry.marker.setOpacity(estimate.opacity);
      entry.marker.setZIndexOffset(selectedFlight?.hex === hex ? 1050 : pinnedFlightHex === hex ? 950 : 850);
      if (entry.html !== html) { entry.html = html; const element = entry.marker.getElement();
        if (element) element.innerHTML = html; else entry.marker.setIcon(L.divIcon({ className: '', html, iconSize: [0,0] })); }
      entry.marker.getElement()?.setAttribute('aria-label', label + ' · estimated position');
      entry.marker.getElement()?.setAttribute('title', label + ' · estimated position');
      entry.marker.setTooltipContent(tooltip); entry.origin.setLatLng(origin).setTooltipContent(`Last received position · ${seconds}s ago`);
      entry.line.setLatLngs([origin,predicted]);
    }
    for (const [hex, entry] of motionMarkers.current) if (!wanted.has(hex)) {
      entry.marker.remove(); entry.origin.remove(); entry.line.remove(); motionMarkers.current.delete(hex);
    }
  }, [motionEstimates, mapInstance, selectedFlight, pinnedFlightHex]);
  useEffect(() => () => { for (const entry of motionMarkers.current.values()) { entry.marker.remove(); entry.origin.remove(); entry.line.remove(); }
    motionMarkers.current.clear(); }, [mapInstance]);

  // Fixed ground and historical reports have no extrapolation, airborne selection, alert or ETA path.
  useEffect(() => {
    if (!mapInstance) return;
    const wanted = new Set<string>();
    for (const report of [...groundReports, ...(showLastSeen ? lastSeenFlights : [])]) {
      if (motionEstimates.has(report.hex)) continue;
      if (report.observedAt === undefined || Date.now() - report.observedAt > LAST_SEEN_LIMIT_MS) continue;
      wanted.add(report.hex);
      let marker = retainedMarkers.current.get(report.hex);
      const freshGround = report.onGround && Date.now() - report.observedAt <= 45_000;
      const state = report.onGround ? freshGround ? 'reported on ground' : 'last reported on ground; current status unknown' : 'last report; current position unknown';
      const label = escapeHtml(`${report.callsign} · ${state} · ${reportAge(report.observedAt)}`);
      const detail = `${label}<br>${escapeHtml(report.registration)} · ${escapeHtml(report.provider ?? 'ADS-B')}<br>Recorded ${escapeHtml(new Date(report.observedAt).toISOString())}`;
      if (!marker) {
        marker = L.circleMarker([report.reportedLat ?? report.lat, report.reportedLon ?? report.lon], { radius: 8, color: freshGround ? '#fbbf24' : '#a8b0bf', weight: 2, fillOpacity: freshGround ? 0.35 : 0.06, dashArray: freshGround ? '' : '3 3' }).addTo(mapInstance);
        marker.bindTooltip(label, { className: 'radar-hover-tooltip', permanent: !!report.onGround && showFacilityLabels && showPlaces, direction: 'top', offset: [0, -8] });
        marker.bindPopup(detail);
        retainedMarkers.current.set(report.hex, marker);
      } else {
        marker.setLatLng([report.reportedLat ?? report.lat, report.reportedLon ?? report.lon]);
        marker.setTooltipContent(label); marker.setPopupContent(detail);
        marker.setStyle({ color: freshGround ? '#fbbf24' : '#a8b0bf', fillOpacity: freshGround ? 0.35 : 0.06, dashArray: freshGround ? '' : '3 3' });
        if (marker.getTooltip()?.options.permanent !== (!!report.onGround && showFacilityLabels && showPlaces)) {
          marker.unbindTooltip(); marker.bindTooltip(label, { className: 'radar-hover-tooltip', permanent: !!report.onGround && showFacilityLabels && showPlaces, direction: 'top', offset: [0, -8] });
        }
      }
    }
    for (const [hex, marker] of retainedMarkers.current) if (!wanted.has(hex)) { marker.remove(); retainedMarkers.current.delete(hex); }
  }, [lastSeenFlights, groundReports, showLastSeen, showFacilityLabels, showPlaces, mapInstance, motionEstimates]);
  useEffect(() => () => { retainedMarkers.current.forEach(marker => marker.remove()); retainedMarkers.current.clear(); }, [mapInstance]);

  useEffect(() => {
    const group = aircraftLayerRef.current;
    if (!group) return;
    const markers = aircraftMarkersRef.current;
    const seen = new Set<string>();

    flights.forEach((flight) => {
      if (motionEstimates.has(flight.hex)) return;
      const isSelected = selectedFlight?.hex === flight.hex;
      const isPinned = pinnedFlightHex === flight.hex;
      const html = createAircraftIconHtml(flight, isSelected, isPinned, currentZoom, showFacilityLabels);
      const tooltip = escapeHtml(
        flight.callsign +
          ' · ' +
          flight.typeFullName +
          ' · ' +
          reported(flight.altitudeReported, flight.altitudeFt, ' ft') +
          ' · ' +
          positionLabel(flight) +
          (flight.turnback ? ' · ' + describeTurnback(flight.turnback) : '')
      );
      const zIndexOffset = isSelected ? 1000 : isPinned ? 900 : flight.turnback ? 800 : 400;
      seen.add(flight.hex);

      const existing = markers.get(flight.hex);
      if (existing) {
        existing.flight = flight;
        existing.marker.setLatLng([flight.lat, flight.lon]);
        existing.marker.setZIndexOffset(zIndexOffset);
        if (existing.html !== html) {
          existing.html = html;
          // Swap the contents only, so the element being tapped stays in the page
          existing.marker.options.icon = L.divIcon({ className: '', html, iconSize: [0, 0] });
          const el = existing.marker.getElement();
          if (el) el.innerHTML = html;
          else existing.marker.setIcon(existing.marker.options.icon);
        }
        if (existing.tooltip !== tooltip) {
          existing.tooltip = tooltip;
          existing.marker.setTooltipContent(tooltip);
        }
        return;
      }

      const marker = L.marker([flight.lat, flight.lon], {
        title: flight.callsign + ' · ' + flight.typeFullName,
        icon: L.divIcon({ className: '', html, iconSize: [0, 0] }),
        zIndexOffset,
      });
      marker.bindTooltip(tooltip, {
        direction: 'top',
        offset: [0, -10],
        className: 'radar-hover-tooltip',
      });
      const entry = { marker, html, tooltip, flight };
      marker.on('click', () => {
        onSelectFlightRef.current(entry.flight);
      });
      markers.set(flight.hex, entry);
      marker.addTo(group);
    });

    for (const [hex, entry] of markers) {
      if (!seen.has(hex)) {
        group.removeLayer(entry.marker);
        markers.delete(hex);
      }
    }
  }, [flights, selectedFlight, pinnedFlightHex, currentZoom, showFacilityLabels, motionEstimates]);

  // Live Blitzortung UK / North Sea lightning WebSocket (connects only while toggled ON)
  useEffect(() => {
    if (!showLiveLightning) {
      setLiveStrikes([]);
      setLightningStatus('idle');
      return;
    }
    const unsub = subscribeLiveNorthSeaLightning((strikes, status) => {
      setLiveStrikes(strikes);
      setLightningStatus(status);
    });
    return () => {
      unsub();
    };
  }, [showLiveLightning]);

  useEffect(() => {
    const group = lightningLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showLiveLightning || liveStrikes.length === 0) return;
    const now = Date.now();
    liveStrikes.forEach((strike) => {
      const ageMin = Math.max(0, Math.round((now - strike.timeMs) / 60_000));
      const observed = observedLightningPresentation(ageMin);
      const color = observed.colour;
      const html = `<div style="transform:translate(-50%,-50%);filter:drop-shadow(0 0 4px #fde04780);opacity:${observed.opacity};color:${color};font-size:21px;line-height:1;font-weight:900;pointer-events:auto;">ϟ</div>`;
      const marker = L.marker([strike.lat, strike.lon], {
        icon: L.divIcon({ className: '', html, iconSize: [0, 0] }),
        zIndexOffset: 760,
      });
      const ageTxt = ageMin < 1 ? 'just now' : `${ageMin}m ago`;
      const latTxt = `${Math.abs(strike.lat).toFixed(2)}°${strike.lat >= 0 ? 'N' : 'S'}`;
      const lonTxt = `${Math.abs(strike.lon).toFixed(2)}°${strike.lon >= 0 ? 'E' : 'W'}`;
      marker.bindTooltip(
        `<div style="font-family:ui-monospace,monospace;font-size:11px;line-height:1.35;">
          <div style="color:${color};font-weight:700;">ϟ Reported Lightning Strike</div>
          <div style="color:#e2e8f0;">${escapeHtml(ageTxt)} · ${escapeHtml(latTxt)}, ${escapeHtml(lonTxt)}</div>
          <div style="color:#94a3b8;font-size:10px;">Source: Blitzortung live network</div>
          <div style="color:#cbd5e1;font-size:10px;">Detection does not identify the triggering cause.</div>
        </div>`,
        { direction: 'top', offset: [0, -8], className: 'radar-hover-tooltip' }
      );
      marker.addTo(group);
    });
  }, [showLiveLightning, liveStrikes]);

  // Live UK Met Office / WMO offshore wave buoys & platform AWS observations
  useEffect(() => {
    if (!showBuoys) return;
    let cancelled = false;
    const controller = new AbortController();
    setBuoysLoading(true);
    fetchOffshoreBuoyStations(controller.signal)
      .then((stations) => {
        if (!cancelled) setBuoyStations(stations);
      })
      .finally(() => {
        if (!cancelled) setBuoysLoading(false);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [showBuoys]);

  useEffect(() => {
    const group = buoysLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showBuoys || buoyStations.length === 0) return;
    const now = Date.now();
    buoyStations.forEach((st) => {
      const ageMin = Math.max(0, Math.round((now - st.observedAt) / 60_000));
      if (ageMin > 360) return;
      const ageTxt = ageMin < 60 ? `${ageMin}m ago` : `${Math.round(ageMin / 60)}h ago`;
      const badge =
        st.waveHeightM !== null
          ? `${st.waveHeightM.toFixed(1)}m`
          : st.windSpeedKts !== null
          ? `${st.windSpeedKts}kt`
          : 'OBS';
      const html = `<div style="transform:translate(-50%,-50%);display:flex;align-items:center;gap:3px;pointer-events:auto;">
        <div style="width:10px;height:10px;transform:rotate(45deg);background:#0ea5e9;border:1.5px solid #e0f2fe;box-shadow:0 0 6px rgba(14,165,233,0.75);"></div>
        <span style="background:rgba(7,11,20,0.88);border:1px solid rgba(56,189,248,0.55);color:#bae6fd;padding:1px 4px;border-radius:3px;font-family:ui-monospace,monospace;font-size:9px;font-weight:700;white-space:nowrap;">${escapeHtml(badge)}</span>
      </div>`;
      const marker = L.marker([st.lat, st.lon], {
        icon: L.divIcon({ className: '', html, iconSize: [0, 0] }),
        zIndexOffset: 560,
      });
      const lines: string[] = [];
      if (st.waveHeightM !== null) {
        lines.push(`Wave Hs: <b>${st.waveHeightM.toFixed(1)} m</b>${st.wavePeriodSec ? ` @ ${st.wavePeriodSec}s` : ''}`);
      }
      if (st.windSpeedKts !== null) {
        const dir = st.windDirDeg !== null ? `${String(st.windDirDeg).padStart(3, '0')}° ` : '';
        lines.push(`Wind: <b>${dir}${st.windSpeedKts} kt</b>${st.windGustKts ? ` (G${st.windGustKts})` : ''}`);
      }
      if (st.pressureHpa !== null) lines.push(`Pressure: ${st.pressureHpa} hPa`);
      if (st.seaTempC !== null) lines.push(`Sea Temp: ${st.seaTempC}°C`);
      marker.bindTooltip(
        `<div style="font-family:ui-monospace,monospace;font-size:11px;line-height:1.4;">
          <div style="color:#38bdf8;font-weight:700;">${escapeHtml(st.name)} <span style="color:#94a3b8;font-weight:400;">(${escapeHtml(st.id)})</span></div>
          ${lines.map((l) => `<div style="color:#e2e8f0;">${l}</div>`).join('')}
          <div style="color:#94a3b8;font-size:10px;">Measured ${escapeHtml(ageTxt)} · UK Met / WMO GTS</div>
        </div>`,
        { direction: 'top', offset: [0, -8], className: 'radar-hover-tooltip' }
      );
      marker.addTo(group);
    });
  }, [showBuoys, buoyStations]);

  // Live nearby ERRV / Standby & Offshore Supply Vessels around the active facility
  useEffect(() => {
    if (!showNearbyVessels) {
      setNearbyVessels([]);
      setVesselsLoading(false);
      return;
    }
    let cancelled = false;
    let controller: AbortController | null = null;

    const loadVessels = () => {
      controller?.abort();
      controller = new AbortController();
      setVesselsLoading(true);
      fetchNearbyVessels(activeFacility.lat, activeFacility.lon, controller.signal)
        .then((res) => {
          if (!cancelled) {
            setNearbyVessels(res.vessels);
            setVesselsConfigured(res.configured);
          }
        })
        .finally(() => {
          if (!cancelled) setVesselsLoading(false);
        });
    };

    loadVessels();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') loadVessels();
    }, 5 * 60_000);

    return () => {
      cancelled = true;
      clearInterval(timer);
      controller?.abort();
    };
  }, [showNearbyVessels, activeFacility.lat, activeFacility.lon]);

  useEffect(() => {
    const group = vesselsLayerRef.current;
    if (!group) return;
    group.clearLayers();
    if (!showNearbyVessels || nearbyVessels.length === 0) return;

    nearbyVessels.forEach((v) => {
      const color =
        v.role === 'ERRV / Standby'
          ? '#34d399'
          : v.role === 'Offshore Supply'
          ? '#38bdf8'
          : v.role === 'Work / Crew'
          ? '#fbbf24'
          : '#94a3b8';
      const rot = typeof v.headingDeg === 'number' ? v.headingDeg : typeof v.cogDeg === 'number' ? v.cogDeg : 0;
      const html = `<div style="transform:translate(-50%,-50%);pointer-events:auto;">
        <svg width="16" height="16" viewBox="0 0 16 16" style="transform:rotate(${rot}deg);filter:drop-shadow(0 1px 3px rgba(0,0,0,0.85));">
          <polygon points="8,1 13,13 8,10.5 3,13" fill="${color}" stroke="#070b14" stroke-width="1.2" />
        </svg>
      </div>`;
      const distNm = calculateDistanceNm(activeFacility.lat, activeFacility.lon, v.lat, v.lon).toFixed(1);
      const speedTxt = typeof v.sogKts === 'number' ? `${v.sogKts.toFixed(1)} kt` : 'Speed —';
      const hdgTxt = typeof v.headingDeg === 'number' ? `${v.headingDeg}°` : typeof v.cogDeg === 'number' ? `${v.cogDeg}°` : '—';
      const mtUrl = buildMarineTrafficUrl(v.mmsi);
      const marker = L.marker([v.lat, v.lon], {
        icon: L.divIcon({ className: '', html, iconSize: [0, 0] }),
        zIndexOffset: 540,
      });
      const tooltipHtml = `<div style="font-family:ui-monospace,monospace;font-size:11px;line-height:1.4;">
        <div style="color:${color};font-weight:700;">${escapeHtml(v.name)}</div>
        <div style="color:#e2e8f0;">${escapeHtml(v.role)} · ${escapeHtml(distNm)} NM</div>
        <div style="color:#cbd5e1;">${escapeHtml(speedTxt)} · Hdg ${escapeHtml(hdgTxt)} · MMSI ${escapeHtml(v.mmsi)}</div>
      </div>`;
      marker.bindTooltip(tooltipHtml, {
        direction: 'top',
        offset: [0, -8],
        className: 'radar-hover-tooltip',
      });
      if (mtUrl) {
        marker.bindPopup(
          `<div style="font-family:ui-monospace,monospace;font-size:11px;line-height:1.45;color:#e2e8f0;background:#0f172a;padding:2px;">
            <div style="color:${color};font-weight:700;">${escapeHtml(v.name)}</div>
            <div>${escapeHtml(v.role)} · ${escapeHtml(distNm)} NM from ${escapeHtml(activeFacility.code)}</div>
            <div style="color:#94a3b8;">${escapeHtml(speedTxt)} · Hdg ${escapeHtml(hdgTxt)} · MMSI ${escapeHtml(v.mmsi)}</div>
            <a href="${escapeHtml(mtUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-top:4px;color:#38bdf8;text-decoration:underline;font-weight:700;">Open on MarineTraffic ↗</a>
          </div>`
        );
      }
      marker.addTo(group);
    });
  }, [showNearbyVessels, nearbyVessels, activeFacility.lat, activeFacility.lon, activeFacility.code]);

  const cycleMapStyle = () => {
    const order: MapStyleMode[] = ['dark_radar', 'nautical_ocean', 'satellite', 'daylight_osm'];
    const nextIdx = (order.indexOf(mapStyle) + 1) % order.length;
    setMapStyle(order[nextIdx]);
  };

  const mapStyleLabel =
    mapStyle === 'dark_radar'
      ? 'Dark Radar'
      : mapStyle === 'nautical_ocean'
      ? 'Ocean Map'
      : mapStyle === 'satellite'
      ? 'Satellite'
      : 'Daylight Map';

  // Never show GO without a forecast: with nothing loaded the card says "NO DATA"
  const hudStatus: 'GO' | 'CAUTION' | 'HOLD' | 'NODATA' = activeHourEval?.status ?? 'NODATA';
  const hudMissing = new Set(activeHourSnap?.missingData ?? []);
  const hudWindGust: number | null = activeHourSnap
    ? hudMissing.has('gusts')
      ? null
      : activeHourSnap.deckWindGustKts ?? activeHourSnap.windGust10mKts
    : weather?.windGustKts ?? null;
  const hudWave: number | null = activeHour ? activeHour.waveHeightM : weather?.significantWaveHeightM ?? null;
  const hudIsShore = SHORE_ASSET_TYPES.has(activeFacility.assetType);
  const spotSignal = weatherSignalPresentation(spotWeather ?? {});

  return (
    <div
      className="radar-map-root relative w-full h-full bg-[#07090e] overflow-hidden select-none"
      data-places-hidden={!showPlaces ? 'true' : undefined}
      data-clean-map={boxesHidden ? 'true' : undefined}
      data-flight-details-open={flightDetailsOpen ? 'true' : undefined}
    >
      {/* Main Leaflet Canvas */}
      <div ref={containerRef} className="w-full h-full z-0" />

      {/* Custom HTML5 Canvas Vector-Field Streamlines & Go/No-Go Threshold Heatmap */}
      <WeatherStreamlineCanvas
        map={mapInstance}
        gridPoints={spatialGrid}
        overlayMode={weatherOverlayMode}
        preset={activePreset}
        activeFacility={activeFacility}
        shoreBaseFacility={shoreBaseFacility}
        corridorAssessment={corridorBypass}
        cleanMapMode={boxesHidden}
      />

      {/* Top-left stack: rig card + overlay key flow in one column so they can never overlap.
          Each card folds down to a tappable chip to keep the map clear on phones. */}
      <div className="map-top-left-stack map-floating absolute top-2.5 left-2.5 right-[68px] lg:right-auto z-[400] flex flex-col items-start gap-1.5 pointer-events-none max-h-[calc(100%-7rem)] overflow-y-auto no-scrollbar">
        {showPlaces && installationFilterControl}
        {showPlaces && !flightDetailsOpen && (rigCardCollapsed ? (
          <div className="cc-rig-shortcuts flex max-w-full flex-wrap items-center gap-1.5">
          <button
            onClick={() => compactCrewMap ? onOpenWeather() : setRigCardCollapsed(false)}
            aria-expanded={compactCrewMap ? undefined : false}
            title={compactCrewMap ? 'Open 7-day weather' : 'Show rig card'}
            className="pointer-events-auto min-h-[36px] max-w-full px-2.5 py-1.5 rounded-full bg-slate-950/92 backdrop-blur-md border border-slate-700 shadow-xl flex items-center gap-1.5 text-[11px] font-mono text-slate-200 cursor-pointer hover:border-cyan-500/60"
          >
            <MapPin className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="font-semibold text-white truncate">{activeFacility.code}</span>
            <span
              className={`font-bold whitespace-nowrap ${
                hudStatus === 'NODATA'
                    ? 'text-slate-400'
                    : hudStatus === 'GO'
                    ? 'text-emerald-400'
                    : hudStatus === 'CAUTION'
                    ? 'text-amber-400'
                    : 'text-rose-400'
              }`}
            >
              {compactCrewMap ? '7-day weather' : <>● {viewMode === 'simple'
                ? hudStatus === 'NODATA'
                  ? 'LOADING'
                  : hudStatus === 'GO'
                  ? 'GOOD'
                  : hudStatus === 'CAUTION'
                  ? 'DELAY?'
                  : 'HOLD'
                : hudStatus === 'NODATA' ? 'NO DATA' : `${activePreset.id} ${hudStatus}`}</>}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          </button>
          {!compactCrewMap && <button onClick={onOpenWeather} aria-label={`7-day weather for ${activeFacility.shortName}`} className="hidden sm:block pointer-events-auto min-h-10 shrink-0 rounded-full border border-cyan-700 bg-slate-950/95 px-3 text-xs font-semibold text-cyan-300">7-day weather →</button>}
          </div>
        ) : (
          <div className="map-reference-card pointer-events-auto w-full sm:w-80 max-w-full bg-slate-950/92 backdrop-blur-md border border-slate-800 rounded-xl p-2 sm:p-2.5 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono text-cyan-400 tracking-tight truncate font-semibold">
                {isFavoriteFacility ? '★ MY FAVOURITE RIG' : 'LOCKED RIG / BASE'} · {activeFacility.code}
              </span>
              <span className="flex items-center gap-1.5 shrink-0">
                {viewMode !== 'simple' && (
                  <span className="text-[10px] font-mono tabular-nums text-slate-400">
                    {activeFacility.elevationFt} FT
                  </span>
                )}
                <button
                  onClick={() => setRigCardCollapsed(true)}
                  aria-label="Minimise rig card"
                  title="Minimise"
                  className="w-7 h-7 -my-1 -mr-1 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                >
                  <ChevronUp className="w-4 h-4" />
                </button>
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 mt-0.5">
              <div className="text-sm font-bold text-white truncate">
                {activeFacility.shortName}
              </div>
              <button
                onClick={() => onToggleFavoriteFacility(activeFacility.id)}
                title={
                  isFavoriteFacility
                    ? 'Saved as Favourite Rig (Tap to remove)'
                    : 'Save as My Favourite Rig on this phone'
                }
                className={`min-h-[34px] px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 border shrink-0 transition-colors cursor-pointer ${
                  isFavoriteFacility
                    ? 'bg-amber-500/20 text-amber-300 border-amber-500/50'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                <Star
                  className={`w-3.5 h-3.5 ${
                    isFavoriteFacility ? 'fill-amber-400 text-amber-400' : 'text-slate-400'
                  }`}
                />
                {isFavoriteFacility ? 'Saved' : 'Save Rig'}
              </button>
            </div>

            {viewMode === 'simple' ? (
              <SimpleFlightAnswer
                daySummaries={daySummaries}
                hasForecast={hourlyForecast.length > 0}
                operators={activeFacility.helicopterOperators}
                onOpenWeather={onOpenWeather}
                onOpenDirectory={onOpenDirectory}
              />
            ) : (
            <>
            <div className="text-[11px] text-slate-400 truncate mt-0.5">
              {activeFacility.fieldOperator} · {activeFacility.assetType} · Base {activeFacility.primaryShoreBase}
            </div>

            {/* Live / Selected Day Weather & Limits Mini-Bar (tappable to open 7-Day Planner) */}
            <button
              onClick={onOpenWeather}
              className="mt-1.5 sm:mt-2 w-full min-h-[38px] px-2.5 py-1.5 rounded-md bg-slate-900/95 hover:bg-slate-900 border border-cyan-500/35 flex flex-col gap-0.5 text-left cursor-pointer transition-colors"
            >
              <div className="w-full flex items-center justify-between gap-1.5 text-[11px] font-mono">
                <span
                  className={`font-bold ${
                    hudStatus === 'NODATA'
                      ? 'text-slate-400'
                      : hudStatus === 'GO'
                      ? 'text-emerald-400'
                      : hudStatus === 'CAUTION'
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  ●{' '}
                  {hudStatus === 'NODATA' ? 'NO DATA' : `${activePreset.id} ${hudStatus}`}
                </span>
                <span className="text-cyan-400 font-sans font-semibold text-[10px]">
                  Open 7-Day Weather →
                </span>
              </div>
              <div className="w-full flex items-center justify-between text-[10px] font-mono text-slate-300 tabular-nums">
                <span>
                  {hudStatus === 'NODATA' && hudWindGust === null
                    ? 'Forecast not loaded'
                    : `Wind ${hudWindGust === null ? 'no data' : `${hudWindGust}kt gusts`} · ${
                        hudWave === null ? (hudIsShore ? 'not at sea' : 'no sea data') : `Waves ${hudWave}m`
                      }`}
                </span>
                <span className="text-slate-400">
                  {activeHour ? `${activeHour.dayNameShort} ${activeHour.hourLabel}Z` : ''}
                </span>
              </div>
            </button>

            {/* Quick Mobile Action Row: Focus Only 1 Rig + Change Rig */}
            <div className="mt-1.5 sm:mt-2 grid grid-cols-2 gap-1.5">
              <button
                onClick={onToggleSingleRigFocus}
                className={`min-h-[36px] px-2 py-1.5 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1 border transition-colors cursor-pointer ${
                  singleRigFocus
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-bold'
                    : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-800'
                }`}
              >
                <Eye className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {singleRigFocus ? `Only ${activeFacility.code} (ON)` : `Only ${activeFacility.code}`}
                </span>
              </button>

              <button
                onClick={onOpenDirectory}
                className="min-h-[36px] px-2 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-slate-800 flex items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Change Rig</span>
              </button>
            </div>
            </>
            )}
          </div>
        ))}

        {/* Triggered-Lightning & Fly-Around Corridor key when ⚡ Lightning overlay is active */}
        {weatherOverlayMode === 'triggered_lightning' &&
          (lightningKeyCollapsed ? (
            <button
              onClick={() => setLightningKeyCollapsed(false)}
              aria-expanded={false}
              title="Show weather event colours"
              className="pointer-events-auto min-h-[36px] max-w-full px-2.5 py-1.5 rounded-full bg-slate-950/92 backdrop-blur-md border border-amber-500/50 shadow-xl flex items-center gap-1.5 text-[11px] font-mono cursor-pointer hover:border-amber-400"
            >
              <Zap className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="font-semibold text-slate-200">Weather event key</span>
              {(['triggered','thunderstorm','showers'] as const).map(kind => <span key={kind} aria-hidden="true" className="hidden h-2 w-2 shrink-0 rounded-full sm:inline-block" style={{backgroundColor:WEATHER_SIGNAL_STYLES[kind].colour}} />)}
              <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            </button>
          ) : (
            <div role="region" aria-label="Lightning and shower map key" className="pointer-events-auto w-full sm:w-80 max-w-full bg-slate-950/94 backdrop-blur-md border border-slate-600 rounded-xl px-2.5 py-2 shadow-xl text-[10px] font-mono space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-amber-300 flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5" /> LIGHTNING &amp; SHOWERS
                </span>
                <button
                  onClick={() => setLightningKeyCollapsed(true)}
                  aria-label="Minimise lightning map key"
                  title="Minimise"
                  className="w-7 h-7 -my-1 -mr-1 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <WeatherSignalLegend hasUnclassified={spatialGrid.some(point => weatherSignalPresentation(point).kind === 'unclassified')} />
              <div
                className={`pt-1 border-t border-slate-800 font-semibold ${
                  corridorBypass.directRisk === 'LOW'
                    ? 'text-emerald-300'
                    : corridorBypass.directRisk === 'HIGH'
                    ? 'text-rose-300'
                    : 'text-amber-300'
                }`}
              >
                {corridorBypass.summaryText}
              </div>
              <div className="text-slate-400 font-sans leading-snug">
                Forecast shading is ChopperCheck&apos;s estimate, not detected strikes or the official triggered-lightning forecast.
                Showers alone do not establish triggered lightning. Blank areas can mean no model signal or missing data.
                The widely spaced forecast samples show broad patterns, not individual shower cells.
                Route line colours show combined severity, not weather type.
              </div>
            </div>
          ))}
      </div>

      {/* Right Map Floating Tactical Controls */}
      <div className="map-controls absolute top-3 right-3 z-[400] flex flex-col gap-1.5 pointer-events-auto">
        <button aria-label="Show last seen helicopter reports" aria-pressed={showLastSeen} onClick={() => setShowLastSeen(previous => !previous)} title="Grey fixed reports up to 10 minutes old; current positions unknown" className={`min-w-11 min-h-11 rounded-lg border px-1 text-[10px] font-semibold cursor-pointer ${showLastSeen ? 'border-slate-300 bg-slate-600 text-white' : 'border-slate-700 bg-slate-950/90 text-slate-300'}`}>Last seen</button>
        <button aria-label="Show estimated helicopter movement" aria-pressed={showMotionEstimates} onClick={onToggleMotionEstimates} title="Faded speed/track estimates for up to two minutes, with last received positions" className={`min-w-11 min-h-11 rounded-lg border px-1 text-[10px] font-semibold cursor-pointer ${showMotionEstimates ? 'border-amber-600 bg-amber-950/80 text-amber-200' : 'border-slate-700 bg-slate-950/90 text-slate-300'}`}>Estimates</button>
        <button
          data-clean-map-toggle="true"
          onClick={boxesHidden ? onToggleControls : onTogglePlaces}
          aria-pressed={boxesHidden || !showPlaces}
          title={boxesHidden ? 'Show map controls' : 'Flights only: hide airports, heliports, rigs, range rings and other location markers'}
          aria-label={boxesHidden ? 'Show map controls' : 'Flights-only map'}
          className={`min-w-[44px] min-h-[44px] rounded-lg flex flex-col items-center justify-center gap-0.5 border text-[9px] font-mono font-semibold transition-colors cursor-pointer ${
            boxesHidden
              ? 'bg-cyan-500 text-slate-950 border-cyan-300'
              : 'bg-slate-950/90 hover:bg-slate-900 text-slate-200 border-slate-800'
          }`}
        >
          {boxesHidden ? <Eye className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
          <span>{boxesHidden ? 'Controls' : showPlaces ? 'Places' : 'Flights only'}</span>
        </button>
        <button
          data-secondary-control="true"
          onClick={() =>
            mapRef.current?.fitBounds(
              [
                [49.6, -11],
                [61.2, 2],
              ],
              { padding: [20, 20], animate: true }
            )
          }
          title="Show UK, Ireland and North Sea tracking area"
          aria-label="Show UK, Ireland and North Sea tracking area"
          className="min-w-[44px] min-h-[44px] bg-slate-950/90 hover:bg-slate-900 text-cyan-300 border border-slate-800 rounded-lg flex items-center justify-center text-[10px] font-semibold cursor-pointer"
        >
          UK/IRE
        </button>
        <button
          onClick={() => mapRef.current?.zoomIn()}
          title="Zoom In"
          aria-label="Zoom In"
          className="min-w-[44px] min-h-[44px] bg-slate-950/90 hover:bg-slate-900 text-slate-200 border border-slate-800 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          onClick={() => mapRef.current?.zoomOut()}
          title="Zoom Out"
          aria-label="Zoom Out"
          className="min-w-[44px] min-h-[44px] bg-slate-950/90 hover:bg-slate-900 text-slate-200 border border-slate-800 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <button
          onClick={() =>
            mapRef.current?.flyTo([activeFacility.lat, activeFacility.lon], 8, { duration: 0.7 })
          }
          title="Center on Active Rig / Airport"
          aria-label="Center on Active Rig or Airport"
          className="min-w-[44px] min-h-[44px] bg-slate-950/90 hover:bg-slate-900 text-cyan-400 border border-slate-800 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
        >
          <Crosshair className="w-4 h-4" />
        </button>
        <button
          onClick={onUseMyGps}
          title="Centre map on my GPS"
          aria-label="Centre map on my GPS"
          className="min-w-[44px] min-h-[44px] bg-slate-950/90 hover:bg-slate-900 text-amber-400 border border-slate-800 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
        >
          <LocateFixed className="w-4 h-4" />
        </button>
        <button
          data-secondary-control="true"
          onClick={() =>
            onChangeWeatherOverlayMode(
              weatherOverlayMode === 'off' ? 'go_nogo_matrix' : 'off'
            )
          }
          title="Toggle Animated Wind Streamlines & Go/No-Go Weather Heatmap"
          className={`min-w-[44px] min-h-[44px] border rounded-lg flex flex-col items-center justify-center transition-colors cursor-pointer px-1 ${
            weatherOverlayMode !== 'off'
              ? 'bg-cyan-500 text-slate-950 border-cyan-300 font-bold'
              : 'bg-slate-950/90 hover:bg-slate-900 text-cyan-400 border-slate-800'
          }`}
        >
          <CloudRainWind className="w-4 h-4" />
          <span className="text-[8px] font-mono mt-0.5 leading-none">WX MAP</span>
        </button>
        <button
          onClick={cycleMapStyle}
          data-map-style="true"
          title={`Switch Map Layer (Current: ${mapStyleLabel})`}
          aria-label={`Switch Map Layer (Current: ${mapStyleLabel})`}
          className="min-w-[44px] min-h-[44px] bg-slate-950/90 hover:bg-slate-900 text-emerald-400 border border-slate-800 rounded-lg flex flex-col items-center justify-center transition-colors cursor-pointer px-1"
        >
          <Globe className="w-4 h-4" />
          <span className="text-[8px] font-mono mt-0.5 leading-none">Style</span>
        </button>
        <button
          data-secondary-control="true"
          onClick={onToggleRangeRings}
          title="Toggle distance rings"
          className={`min-w-[44px] min-h-[44px] border rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
            showRangeRings
              ? 'bg-cyan-950/90 text-cyan-300 border-cyan-500/60'
              : 'bg-slate-950/90 text-slate-400 border-slate-800 hover:bg-slate-900'
          }`}
        >
          <Compass className="w-4 h-4" />
        </button>
        <button
          data-secondary-control="true"
          onClick={onToggleFacilityLabels}
          title="Toggle Rig & Aircraft Labels"
          className={`min-w-[44px] min-h-[44px] border rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
            showFacilityLabels
              ? 'bg-cyan-950/90 text-cyan-300 border-cyan-500/60'
              : 'bg-slate-950/90 text-slate-400 border-slate-800 hover:bg-slate-900'
          }`}
        >
          <Layers className="w-4 h-4" />
        </button>
      </div>

      {/* Floating Multi-Model Offshore Weather, 7-Day Time Machine & Go/No-Go Control Dock */}
      <div className={`${compactCrewMap ? 'hidden' : viewMode === 'simple' ? 'hidden lg:block' : ''} map-floating absolute bottom-2 right-2 left-2 sm:bottom-2.5 sm:right-2.5 sm:left-auto z-[400] bg-slate-950/94 backdrop-blur-md border border-slate-800 rounded-xl p-2 sm:p-2.5 pointer-events-auto shadow-2xl max-w-full sm:max-w-[580px] space-y-1.5`}>
        {/* Compact Single-Row Summary Bar when collapsed (phones & tablets, < lg) */}
        <div className="flex lg:hidden items-center justify-between gap-1.5">
          <button
            onClick={() => setMobileDockOpen((prev) => !prev)}
            className="min-h-[38px] px-2 py-1 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center gap-1.5 text-[11px] font-mono text-slate-200 min-w-0 flex-1 cursor-pointer"
          >
            <CloudRainWind className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
            <span className="truncate">
              {activeHour ? `${activeHour.dayNameShort} ${activeHour.hourLabel}Z` : 'NOW'} ·{' '}
              {WEATHER_MODELS_META.find((m) => m.id === weatherModelId)?.shortName || weatherModelId} ·{' '}
              {activePreset.id}
            </span>
          </button>

          <button
            aria-label="Toggle lightning and shower estimates"
            onClick={() =>
              onChangeWeatherOverlayMode(
                weatherOverlayMode === 'triggered_lightning' ? 'go_nogo_matrix' : 'triggered_lightning'
              )
            }
            className={`min-h-[38px] px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
              weatherOverlayMode === 'triggered_lightning'
                ? 'bg-amber-400 text-slate-950 border-amber-300 font-bold'
                : 'bg-slate-900 text-amber-300 border-amber-500/40'
            }`}
          >
            {weatherOverlayMode === 'triggered_lightning' ? '⚡ Forecast ON' : '⚡ Forecast'}
          </button>

          <button
            onClick={() => setShowRainRadar((prev) => !prev)}
            className={`min-h-[38px] px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
              showRainRadar
                ? 'bg-sky-400 text-slate-950 border-sky-300'
                : 'bg-slate-900 text-sky-300 border-sky-500/40'
            }`}
          >
            {showRainRadar ? 'Rain ON' : 'Rain'}
          </button>

          <button
            onClick={() => setMobileDockOpen((prev) => !prev)}
            aria-expanded={mobileDockOpen}
            className="min-h-[38px] px-2.5 py-1 rounded-lg bg-cyan-500/15 text-cyan-300 border border-cyan-500/40 text-[11px] font-mono font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {mobileDockOpen ? (
              <>
                <span>Done</span>
                <ChevronDown className="w-3.5 h-3.5" />
              </>
            ) : (
              <>
                <span>Layers</span>
                <ChevronUp className="w-3.5 h-3.5" />
              </>
            )}
          </button>
        </div>

        {/* Full 3-Row Controls: Always visible on >= lg, expandable on phones & tablets */}
        <div className={`${mobileDockOpen ? 'block' : 'hidden'} lg:block space-y-1.5`}>
          {/* Row 1: 7-Day Forecast Day Picker (Tap Mon, Tue, etc. to preview future flight limits on map) */}
          {daySummaries.length > 0 && (
            <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-slate-800/80 overflow-x-auto no-scrollbar">
              <div className="flex items-center gap-1 shrink-0">
                <Calendar className="w-3 h-3 text-cyan-400" />
                <span className="text-[10px] font-mono text-cyan-400 font-semibold uppercase">
                  DAY:
                </span>
                {daySummaries.slice(0, 7).map((d) => {
                  const isDayActive = activeHour?.dayKey === d.dayKey;
                  const dotColor =
                    d.overallStatus === 'HOLD'
                      ? 'text-rose-400'
                      : d.overallStatus === 'CAUTION'
                      ? 'text-amber-400'
                      : 'text-emerald-400';
                  return (
                    <button
                      key={d.dayKey}
                      onClick={() => onChangeSelectedHourIdx(d.representativeHourIndex)}
                      className={`px-2 py-1.5 sm:py-0.5 rounded text-[10px] font-mono whitespace-nowrap flex items-center gap-1 transition-colors cursor-pointer ${
                        isDayActive
                          ? 'bg-cyan-500 text-slate-950 font-bold'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-800'
                      }`}
                    >
                      <span className={isDayActive ? 'text-slate-950' : dotColor}>●</span>
                      <span>{d.dayNameShort}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  onClick={onOpenWeather}
                  className="px-2 py-1.5 sm:py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 text-[10px] font-mono whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {activeHour
                    ? `${activeHour.dayNameShort} ${activeHour.hourLabel} UTC`
                    : '7-Day Details'}
                </button>
                {onChangeViewMode && (
                  <button
                    onClick={() => onChangeViewMode(viewMode === 'simple' ? 'detailed' : 'simple')}
                    className={`px-2 py-1.5 sm:py-0.5 rounded text-[10px] font-mono font-bold whitespace-nowrap shrink-0 border cursor-pointer ${
                      viewMode === 'simple'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-amber-400 text-slate-950 border-amber-300'
                    }`}
                  >
                    {viewMode === 'simple' ? '⚙️ Pro Mode' : '✓ Pro Mode ON'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Row 2: Weather Overlay Streamline Mode Selector */}
          <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800/80 overflow-x-auto no-scrollbar">
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-[10px] font-mono text-cyan-400 font-semibold uppercase">
                MAP WEATHER:
              </span>
              {(viewMode === 'simple'
                ? ([
                    { id: 'off', label: 'Off' },
                    { id: 'go_nogo_matrix', label: 'Flight Status Map' },
                    { id: 'triggered_lightning', label: '⚡ Lightning / showers (est.)' },
                    { id: 'wind_surface', label: 'Wind' },
                    { id: 'wave_swell', label: 'Waves' },
                  ] as Array<{ id: WeatherOverlayMode; label: string }>)
                : ([
                    { id: 'off', label: 'Off' },
                    { id: 'go_nogo_matrix', label: 'Go/No-Go Matrix' },
                    { id: 'triggered_lightning', label: '⚡ Lightning / showers (est.)' },
                    { id: 'wind_surface', label: '10m Wind' },
                    { id: 'wind_950hpa', label: '950hPa (1,800ft)' },
                    { id: 'wind_850hpa', label: '850hPa (5,000ft)' },
                    { id: 'wave_swell', label: 'Waves (Hs)' },
                    { id: 'freezing_icing', label: '0°C Icing' },
                  ] as Array<{ id: WeatherOverlayMode; label: string }>)
              ).map((m) => (
                <button
                  key={m.id}
                  onClick={() => onChangeWeatherOverlayMode(m.id)}
                  className={`px-2 py-1.5 sm:py-0.5 rounded text-[10px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                    weatherOverlayMode === m.id
                      ? m.id === 'triggered_lightning'
                        ? 'bg-amber-400 text-slate-950 font-bold border border-amber-300'
                        : 'bg-cyan-500 text-slate-950 font-bold'
                      : m.id === 'triggered_lightning'
                      ? 'bg-amber-950/60 hover:bg-amber-900/60 text-amber-300 border border-amber-500/50'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800'
                  }`}
                >
                  {m.label}
                </button>
              ))}
              <button
                onClick={() => setShowRainRadar((prev) => !prev)}
                title="Toggle animated RainViewer precipitation & squall radar"
                className={`px-2 py-1.5 sm:py-0.5 rounded text-[10px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                  showRainRadar
                    ? 'bg-sky-400 text-slate-950 font-bold'
                    : 'bg-slate-900 hover:bg-slate-800 text-sky-300 border border-sky-500/40'
                }`}
              >
                {showRainRadar && activeRainFrame
                  ? `Rain (${activeRainFrame.frameTimeIso}Z)`
                  : 'Rain Radar'}
              </button>
              {showRainRadar && rainFrames.length > 1 && (
                <button
                  onClick={() => {
                    setRainLoopPlaying((p) => {
                      const next = !p;
                      if (!next) setRainFrameIdx(rainFrames.length - 1);
                      return next;
                    });
                  }}
                  title={rainLoopPlaying ? 'Pause radar loop' : 'Play 60-min radar loop'}
                  className="px-2 py-1.5 sm:py-0.5 rounded text-[10px] font-mono bg-slate-900 hover:bg-slate-800 text-sky-300 border border-sky-500/40 cursor-pointer"
                >
                  {rainLoopPlaying ? '⏸' : '▶'}
                </button>
              )}
              <button
                onClick={() => setShowLiveLightning((prev) => !prev)}
                title="Reported Blitzortung lightning strikes (last 30 min); triggering cause is not identified"
                className={`px-2 py-1.5 sm:py-0.5 rounded text-[10px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                  showLiveLightning
                    ? 'bg-yellow-300 text-slate-950 font-bold'
                    : 'bg-slate-900 hover:bg-slate-800 text-yellow-300 border border-yellow-500/40'
                }`}
              >
                {showLiveLightning ? `ϟ Observed strikes (${liveStrikes.length})` : 'ϟ Observed strikes'}
              </button>
              <button
                onClick={() => setShowBuoys((prev) => !prev)}
                title="Show live UK Met Office / WMO offshore wave buoys & platform weather sensors"
                className={`px-2 py-1.5 sm:py-0.5 rounded text-[10px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                  showBuoys
                    ? 'bg-cyan-400 text-slate-950 font-bold'
                    : 'bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/40'
                }`}
              >
                {showBuoys
                  ? buoysLoading
                    ? 'Buoys…'
                    : `Buoys (${buoyStations.length})`
                  : 'Buoys'}
              </button>
              <button
                onClick={() => setShowNearbyVessels((prev) => !prev)}
                title="Show live AIS standby vessels (ERRVs) & supply boats near the selected rig"
                className={`px-2 py-1.5 sm:py-0.5 rounded text-[10px] font-mono whitespace-nowrap transition-colors cursor-pointer ${
                  showNearbyVessels
                    ? 'bg-emerald-400 text-slate-950 font-bold'
                    : 'bg-slate-900 hover:bg-slate-800 text-emerald-300 border border-emerald-500/40'
                }`}
              >
                {showNearbyVessels
                  ? vesselsLoading
                    ? 'Vessels…'
                    : `Vessels (${nearbyVessels.length})`
                  : 'Vessels'}
              </button>
            </div>
          </div>

          {(showLiveLightning || showBuoys || showNearbyVessels) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono text-slate-300 pb-1 border-b border-slate-800/80">
              {showLiveLightning && (
                <span className="text-yellow-300">
                  ϟ Reported strikes (30m): {liveStrikes.length} in UK/NS{' '}
                  <span className="text-slate-400">
                    ({lightningStatus === 'live' ? 'live' : lightningStatus === 'connecting' ? 'connecting…' : 'reconnecting…'})
                  </span>
                </span>
              )}
              {showBuoys && (
                <span className="text-cyan-300">
                  ◆ Buoys: {buoysLoading ? 'loading…' : `${buoyStations.length} UK/NS live`}
                </span>
              )}
              {showNearbyVessels && (
                <span className="text-emerald-300">
                  ▲ Vessels near {activeFacility.code}:{' '}
                  {vesselsLoading
                    ? 'scanning AIS…'
                    : vesselsConfigured === false
                    ? 'AIS feed deploying'
                    : nearbyVessels.length === 0
                    ? 'none in 10 NM'
                    : `${nearbyVessels.length} live (${nearbyVessels.filter((v) => v.role === 'ERRV / Standby').length} ERRV · ${nearbyVessels.filter((v) => v.role === 'Offshore Supply').length} Supply)`}
                </span>
              )}
            </div>
          )}

          {/* Row 3: Model Source & Airframe Limit Preset Row (Shown in Pro View) */}
          {viewMode === 'detailed' && (
          <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar text-[10px] font-mono">
            <div className="flex items-center gap-1 shrink-0">
              <span className="text-slate-400">MODEL:</span>
              {WEATHER_MODELS_META.map((mod) => (
                <button
                  key={mod.id}
                  onClick={() => onChangeWeatherModelId(mod.id)}
                  title={`${mod.shortName} (${mod.agency} · ${mod.resolution})`}
                  className={`px-2 py-1.5 sm:py-0.5 rounded whitespace-nowrap cursor-pointer ${
                    weatherModelId === mod.id
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                  }`}
                >
                  {mod.shortName}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <span className="text-slate-400">LIMITS:</span>
              {(['S92', 'AW189', 'H175', 'AW139', 'H160'] as AirframePresetId[]).map((presetId) => (
                <button
                  key={presetId}
                  onClick={() => onChangeAirframePresetId(presetId)}
                  className={`px-2 py-1.5 sm:py-0.5 rounded whitespace-nowrap cursor-pointer ${
                    airframePresetId === presetId
                      ? 'bg-emerald-400 text-slate-950 font-bold'
                      : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-slate-800'
                  }`}
                >
                  {AIRFRAME_PRESETS[presetId].id}
                </button>
              ))}
            </div>
          </div>
          )}

          {/* Mobile-only Quick Map Rings & Labels toggles inside expanded Layers drawer */}
          <div className="flex sm:hidden items-center gap-1.5 pt-1 border-t border-slate-800/80 text-[10px] font-mono">
            <button
              onClick={onToggleRangeRings}
              className={`flex-1 py-1.5 px-2 rounded border text-center cursor-pointer ${
                showRangeRings
                  ? 'bg-cyan-950/90 text-cyan-300 border-cyan-500/60'
                  : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              {showRangeRings ? 'Range Rings: ON' : 'Range Rings: OFF'}
            </button>
            <button
              onClick={onToggleFacilityLabels}
              className={`flex-1 py-1.5 px-2 rounded border text-center cursor-pointer ${
                showFacilityLabels
                  ? 'bg-cyan-950/90 text-cyan-300 border-cyan-500/60'
                  : 'bg-slate-900 text-slate-400 border-slate-800'
              }`}
            >
              {showFacilityLabels ? 'Labels: ON' : 'Labels: OFF'}
            </button>
          </div>
        </div>
      </div>

      {/* Bottom-Left Live Ventusky-Style Spot-Check Cursor / Tap Weather Readout */}
      <div role="group" aria-label="Map coordinates and spot weather" className={`map-floating hidden xl:flex flex-wrap absolute ${compactCrewMap ? 'bottom-14 max-w-[calc(100%-6rem)]' : 'bottom-3 max-w-[calc(100%-610px)]'} left-3 z-[400] items-center gap-x-2.5 gap-y-1 bg-slate-950/92 backdrop-blur-md border border-slate-800 rounded-lg px-3 py-1.5 text-[11px] font-mono text-slate-300 pointer-events-auto`}>
        <span className="text-slate-400 tabular-nums">
          SPOT ({fmtLatLon(cursorCoords.lat, cursorCoords.lon)}):
        </span>
        {spotWeather ? (
          <>
            <span
              className={`font-bold ${
                spotWeather.status === 'GO'
                  ? 'text-emerald-400'
                  : spotWeather.status === 'CAUTION'
                  ? 'text-amber-400'
                  : 'text-rose-400'
              }`}
            >
              ● {spotWeather.status}
            </span>
            <span className="text-white tabular-nums">
              10m {spotWeather.windSpeed10mKts}G{spotWeather.windGust10mKts}kt
            </span>
            <span className="text-cyan-300 tabular-nums">
              950hPa {spotWeather.windSpeed950hPaKts}kt
            </span>
            <span className="text-sky-300 tabular-nums">
              {spotWeather.waveHeightM === null ? 'No sea data' : `Wave ${spotWeather.waveHeightM}m`}
            </span>
            <span className="text-purple-300 tabular-nums">
              0°C {spotWeather.freezingLevelFt.toLocaleString()}ft
            </span>
            <span
              className="tabular-nums font-semibold"
              style={{color:spotSignal.colour}}
            >
              {spotSignal.shortLabel}{spotSignal.kind === 'none' ? '' : ` · ${spotSignal.severity} (est.)`}
            </span>
          </>
        ) : (
          <span className="text-slate-400">Move cursor over North Sea</span>
        )}
        {onLockMapSpot && (
          <button
            onClick={() => clickedSpot && onLockMapSpot(clickedSpot.lat, clickedSpot.lon)}
            disabled={!clickedSpot}
            title={
              clickedSpot
                ? `Show the 7-day weather and SAR planner for ${fmtLatLon(clickedSpot.lat, clickedSpot.lon)}`
                : 'Click a spot on the map first'
            }
            className="px-2 py-0.5 rounded bg-orange-500/20 hover:bg-orange-500/35 border border-orange-500/50 text-orange-300 font-bold text-[10px] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {clickedSpot
              ? `📍 Weather for clicked spot (${fmtLatLon(clickedSpot.lat, clickedSpot.lon)})`
              : '📍 Click the map to pick a spot'}
          </button>
        )}
      </div>
    </div>
  );
};
