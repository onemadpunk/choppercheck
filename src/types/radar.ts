export type AssetType =
  | 'Map reference'
  | 'GPS location'
  | 'Custom location'
  | 'Fixed Platform'
  | 'FPSO'
  | 'Semi-Sub'
  | 'Jack-Up'
  | 'Shore Heliport'
  | 'SAR Base'
  | 'UK Airport'
  | 'Norwegian Hub'
  | 'Hospital Helipad';

export type SectorId =
  | 'all_uk_offshore'
  | 'apache_north_sea'
  | 'west_of_shetland'
  | 'uk_north_sea'
  | 'irish_sea'
  | 'southern_north_sea'
  | 'norway_ncs'
  | 'scotland_airports'
  | 'uk_airports';

export type FieldOperator =
  | 'Adura'
  | 'Apache'
  | 'bp'
  | 'Shell'
  | 'Equinor'
  | 'Harbour Energy'
  | 'TotalEnergies'
  | 'Ithaca Energy'
  | 'Dana Petroleum'
  | 'Hibiscus Petroleum'
  | 'EnQuest'
  | 'CNOOC'
  | 'NEO Next+'
  | 'TAQA'
  | 'Serica Energy'
  | 'CNR International'
  | 'INEOS'
  | 'Centrica'
  | 'Offshore Drilling / MODU'
  | 'Spirit Energy'
  | 'Eni UK'
  | 'Perenco'
  | 'Aker BP'
  | 'ConocoPhillips'
  | 'Vår Energi'
  | 'HM Coastguard / SAR'
  | 'UK Airport / Heliport'
  | 'NHS / Hospital Helipad'
  | 'Avinor / Norway Hub';

export type HelicopterOperator =
  | 'Unknown'
  | 'Bristow'
  | 'CHC'
  | 'OHS'
  | 'NHV'
  | 'HM Coastguard'
  | 'Irish Coast Guard'
  | 'Norwegian SAR'
  | 'Commercial Airline'
  | 'Cargo / Military';

export type TrafficCategory =
  | 'offshore_heli'
  | 'coastguard_sar'
  | 'commercial_fixed_wing'
  | 'military_cargo';

export type FlightStatus = 'position_reported';

export interface InstallationOrAirport {
  id: string;
  code: string; // e.g. 'FC', 'EGPD', 'EGPK', 'EGPB'
  heliAdminAliases?: string[]; // e.g. ['ABZ'] for EGPD, ['LSI'] for EGPB, ['GL'] for Glen Lyon, ['CULZ'] for Culzean, ['EPUQ'] for Elgin
  name: string;
  shortName: string;
  fieldOperator: FieldOperator;
  assetType: AssetType;
  sector: SectorId;
  lat: number;
  lon: number;
  elevationFt: number;
  helideckDValueM?: number;
  maxHeliType?: string;
  primaryShoreBase: string;
  helicopterOperators: HelicopterOperator[];
  regionLabel: string;
  notes?: string;
  mmsi?: string;
  imo?: string;
  isMobileUnit?: boolean;
  aisUpdatedAt?: number;
  aisSource?: string;
}

export interface TrailPoint {
  lat: number;
  lon: number;
  altFt: number;
  timestamp: number;
}

export interface TurnbackInfo {
  status: 'returning' | 'landed'; // heading back to base, or seen back at base
  baseCode: string;
  baseName: string;
  maxDistanceNm: number; // furthest distance from base before turning
  turnedAt: number; // time at the furthest point
  detectedAt: number;
  backAt?: number;
}

export interface AircraftTarget {
  onGround?: boolean; // Explicit provider ground state, never inferred from low speed/altitude or rig proximity.
  observedAt?: number;
  provider?: string;
  reportedLat?: number;
  reportedLon?: number;
  altitudeReported?: boolean;
  speedReported?: boolean;
  trackReported?: boolean;
  verticalRateReported?: boolean;
  hex: string;
  callsign: string;
  flightNumber: string;
  registration: string;
  identityReference?: { sourceName: string; sourceUrl: string; checkedAt: string; fields: string[] };
  typeCode: string; // e.g., 'S92', 'H175', 'A189', 'B738'
  typeFullName: string; // e.g., 'Sikorsky S-92A Helibus'
  category: TrafficCategory;
  operator: string;
  helicopterOperator?: HelicopterOperator;
  isRotary?: boolean;
  fieldOperatorServed?: FieldOperator;
  lat: number;
  lon: number;
  altitudeFt: number;
  groundSpeedKts: number;
  groundSpeedMph: number;
  verticalRateFpm: number;
  trackDeg: number;
  squawk: string;
  originCode: string;
  originName: string;
  destinationCode: string;
  destinationName: string;
  destinationRigId?: string;
  scheduledDepTime: string;
  estimatedArrTime: string;
  status: FlightStatus;
  distanceFromRefNm: number;
  distanceFromRefMiles: number;
  bearingFromRefDeg: number;
  etaToRefMinutes: number | null;
  source: 'live_adsb' | 'dead_reckoning';
  trail: TrailPoint[];
  turnback?: TurnbackInfo; // air-turnback / return-to-base seen in the live track
  // Extended real Mode-S / ADS-B EHS telemetry (only populated when reported by the aircraft)
  isMilitary?: boolean;
  altGeomFt?: number;
  iasKts?: number;
  tasKts?: number;
  mach?: number;
  windDirDeg?: number;
  windSpeedKts?: number;
  oatC?: number;
  tatC?: number;
  rollDeg?: number;
  magHeadingDeg?: number;
  trueHeadingDeg?: number;
  navQnhHpa?: number;
  navAltitudeMcpFt?: number;
  navModes?: string[];
  rssiDbfs?: number;
  messagesCount?: number;
  adsbSourceType?: string;
  emergency?: string;
}

export interface HelideckWeatherState {
  windSpeedKts: number | null;
  windGustKts: number | null;
  windDirectionDeg: number | null;
  significantWaveHeightM: number | null;
  swellPeriodSec: number | null;
  visibilityKm: number | null;
  temperatureC: number | null;
  pressureMslHpa: number | null;
  weatherTime: number | null;
  marineTime: number | null;
  metarTime: number | null;
  cap437Status: 'UNAVAILABLE' | 'GO' | 'CAUTION' | 'HOLD';
  cap437Reason: string;
  updatedAt: string;
  shoreBaseIcao?: string;
  rawMetar?: string;
  rawTaf?: string;
  flightCategory?: 'VFR' | 'MVFR' | 'IFR' | 'LIFR';
  delayRiskLevel?: 'LOW' | 'MODERATE' | 'HIGH';
  delayRiskSummary?: string;
}

// ============================================================================
// MULTI-MODEL OFFSHORE WEATHER & VECTOR STREAMLINE ENGINE (UKMO UKV / ICON / ECMWF / GFS / GEM)
// ============================================================================

export type WeatherModelId =
  | 'ukmo_seamless'
  | 'icon_seamless'
  | 'gfs_seamless'
  | 'ecmwf_ifs025'
  | 'gem_seamless';

export type WeatherOverlayMode =
  | 'off'
  | 'go_nogo_matrix'
  | 'wind_surface'
  | 'wind_10m'
  | 'wind_950hpa'
  | 'wind_850hpa'
  | 'wave_swell'
  | 'freezing_icing'
  | 'triggered_lightning';

export type AirframePresetId = 'S92' | 'AW189' | 'H175' | 'AW139' | 'H160';

export interface AirframeLimitPreset {
  id: AirframePresetId;
  name: string;
  maxHelideckGustKts: number;
  cautionGustKts: number;
  minCloudCeilingFt: number;
  minVisibilityKm: number;
  /** Certified for flight in icing conditions (full ice protection): S-92A, AW189 FIPS. */
  fullIceProtection: boolean;
  maxFpsoWaveHeightM: number;
  maxPitchRollDegDay: number;
  maxPitchRollDegNight: number;
  maxInclinationDegDay: number;
  maxInclinationDegNight: number;
  maxShrMsDay: number;
  maxShrMsNight: number;
  /** HCA night limits for Category 1 semi-submersibles (less restrictive than other Cat 1 vessels such as FPSOs). */
  maxPitchRollDegNightSemiSub: number;
  maxInclinationDegNightSemiSub: number;
  maxShrMsNightSemiSub: number;
}

export type FlightOpsMode = '24h_ops' | 'daylight_only';

export interface CustomRigOverride {
  maxGustKts?: number;
  maxWaveM?: number;
  minCeilingFt?: number;
  maxPitchRollDeg?: number;
  maxInclinationDeg?: number;
  maxShrMs?: number;
  daylightOnlyDeck?: boolean;
  vesselHeadingDeg?: number;
}

export interface ModelPointSnapshot {
  modelId: WeatherModelId;
  modelShortName: string;
  resolutionLabel: string;
  windSpeed10mKts: number;
  windDir10mDeg: number;
  windGust10mKts: number;
  windSpeed80mKts?: number;
  windDir80mDeg?: number;
  deckWindSpeedKts?: number;
  deckWindGustKts?: number;
  approachShearKts?: number;
  windSpeed950hPaKts: number;
  windDir950hPaDeg: number;
  /** Model temperature at 950 hPa (about 1,800 ft, the usual transit level); null when no model has it. */
  temp950hPaC: number | null;
  windSpeed850hPaKts: number;
  windDir850hPaDeg: number;
  freezingLevelFt: number;
  cloudCeilingFt: number;
  visibilityKm: number;
  precipMmHr: number;
  temp2mC: number;
  dewPoint2mC?: number;
  dewSpreadC?: number;
  capeJkg?: number;
  wmoWeatherCode?: number;
  convectiveShowersMm?: number;
  minus10IsothermFt?: number;
  sstMinus500C?: number;
  lightningRisk?: 'LOW' | 'MODERATE' | 'HIGH';
  lightningType?: 'NONE' | 'TRIGGERED_WINTER' | 'CONVECTIVE_SHOWER' | 'NATURAL_TS';
  fogSpreadRisk?: 'LOW' | 'MODERATE' | 'HIGH';
  qnhHpa: number | null;
  status: 'GO' | 'CAUTION' | 'HOLD';
  statusReason: string;
  /** Values this model did not supply for this hour (e.g. 'wind', 'low cloud'). Such hours are never GO. */
  missingData?: string[];
  /** Gaps in this model filled with another model's real value, e.g. 'gusts from ICON-EU'. */
  filledData?: string[];
}

export interface MultiModelHourEntry {
  hourIndex: number;
  hourIso: string;
  hourLabel: string;
  dayKey: string;
  dayNameShort: string;
  dayNameFull: string;
  dateShort: string;
  isNight?: boolean;
  /** Significant wave height; null when there is no sea data (inland points or a failed marine request). */
  waveHeightM: number | null;
  swellPeriodSec: number | null;
  swellDirDeg: number | null;
  swellWaveHeightM?: number;
  swellWavePeriodSec?: number;
  swellWaveDirDeg?: number;
  seaSurfaceTempC: number | null;
  /** Set when waves come from a nearby sea point because the rig sits on a land cell of the wave model */
  seaDataNote?: string;
  models: Record<WeatherModelId, ModelPointSnapshot>;
}

export interface DayFlightWindowSummary {
  dayKey: string;
  dayNameShort: string;
  dayNameFull: string;
  dateShort: string;
  representativeHourIndex: number;
  overallStatus: 'GO' | 'CAUTION' | 'HOLD';
  maxGustKts: number | null;
  maxWaveM: number | null;
  minCeilingFt: number | null;
  minFreezingFt: number | null;
  goHoursCount: number;
  cautionHoursCount: number;
  holdHoursCount: number;
  lightningHoursCount?: number;
  hasLightningRisk?: boolean;
  consensusBadge?: string;
  /** Plain words for what drives a CAUTION or HOLD day, e.g. "strong wind" (simple view). */
  plainCause?: string;
  /** False when no daytime hours were left to judge (e.g. "today" late in the evening). */
  coversDaytime?: boolean;
  primaryRiskReason: string;
}

export interface NearbyStationMetar {
  icao: string;
  label: string;
  distanceNm: number;
  bearingDeg: number;
  rawOb: string;
  rawTaf?: string;
  flightCategory?: 'VFR' | 'MVFR' | 'IFR' | 'LIFR';
  seaTempC?: number;
  seaStateCode?: number;
  seaStateLabel?: string;
  obsTimeMs?: number;
}

export interface FiveModelConsensusSummary {
  totalModels: number;
  goCount: number;
  cautionCount: number;
  holdCount: number;
  agreementCount: number;
  consensusStatus: 'GO' | 'CAUTION' | 'HOLD';
  isSplit: boolean;
  headline: string;
  gustMinKts: number;
  gustMaxKts: number;
  freezeMinFt: number;
  freezeMaxFt: number;
  dissentingModels: string[];
  /** Models left out of the vote because they had gaps for this hour. */
  noDataModels: string[];
}

export interface CorridorWaypointProfile {
  label: string;
  code: string;
  lat: number;
  lon: number;
  distanceFromShoreNm: number;
  windSpeed10mKts: number;
  windGust10mKts: number;
  windDir10mDeg: number;
  windSpeed950hPaKts: number;
  windDir950hPaDeg: number;
  windSpeed850hPaKts: number;
  windDir850hPaDeg: number;
  headwind950Kts: number;
  freezingLevelFt: number;
  cloudCeilingFt: number;
  visibilityKm: number;
  /** null at the shore airport (no sea limit) or where there is no sea data. */
  waveHeightM: number | null;
  dewSpreadC?: number;
  capeJkg?: number;
  lightningRisk?: 'LOW' | 'MODERATE' | 'HIGH';
  precipMmHr?: number;
  isFpso?: boolean;
  status: 'GO' | 'CAUTION' | 'HOLD';
  /** model_estimate: worked out from model temperature/dewpoint/low cloud. metar: reported by the airport. */
  ceilingSource?: 'model_estimate' | 'metar';
  ceilingStationIcao?: string;
  missingData?: string[];
}

export interface SpatialWeatherGridPoint {
  lat: number;
  lon: number;
  windSpeed10mKts: number;
  windDir10mDeg: number;
  windGust10mKts: number;
  windSpeed950hPaKts: number;
  windDir950hPaDeg: number;
  windSpeed850hPaKts: number;
  windDir850hPaDeg: number;
  freezingLevelFt: number;
  cloudCeilingFt: number;
  visibilityKm: number;
  waveHeightM: number | null;
  waveDirDeg: number | null;
  seaSurfaceTempC: number | null;
  precipMmHr?: number;
  capeJkg?: number;
  wmoWeatherCode?: number;
  minus10IsothermFt?: number;
  lightningRisk?: 'LOW' | 'MODERATE' | 'HIGH';
  lightningType?: 'NONE' | 'TRIGGERED_WINTER' | 'CONVECTIVE_SHOWER' | 'NATURAL_TS';
  missingData?: string[];
}

export interface HeliportTerminal {
  id: string;
  operator: HelicopterOperator;
  airportCode: string;
  terminalName: string;
  address: string;
  postcode: string;
  lat: number;
  lon: number;
  checkInWindow: string;
  baggageRules: string;
  fieldsServed: string;
  phone: string;
  liveAirportBoardUrl: string;
}

export interface FlightAlertEvent {
  id: string;
  timestamp: string;
  callsign: string;
  typeFullName: string;
  triggerType: 'AIRBORNE_LIFTOFF' | 'RING_25NM' | 'RING_10NM' | 'SAR_OR_7700' | 'TURNBACK';
  message: string;
}
