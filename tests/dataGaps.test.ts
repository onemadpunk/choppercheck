import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFiveModelConsensus,
  evaluateFacilityHour,
  evaluateHourWithLimits,
  buildContextAwareSevenDaySummaries,
  computeEstimatedFpsoDeckMotion,
} from '../src/utils/solarAndMetUtils.ts';
import {
  AIRFRAME_PRESETS,
  evaluateAirframeLimits,
  interpolateSpotWeatherAtLatLon,
} from '../src/services/multiModelWeatherService.ts';
import type { ModelPointSnapshot, MultiModelHourEntry, SpatialWeatherGridPoint } from '../src/types/radar.ts';

const preset = AIRFRAME_PRESETS.S92;

const snap = (over: Partial<ModelPointSnapshot> = {}): ModelPointSnapshot => ({
  modelId: 'ukmo_seamless',
  modelShortName: 'UKMO UKV',
  resolutionLabel: '2 km',
  windSpeed10mKts: 14,
  windDir10mDeg: 240,
  windGust10mKts: 20,
  windSpeed950hPaKts: 20,
  windDir950hPaDeg: 250,
  temp950hPaC: 5,
  windSpeed850hPaKts: 25,
  windDir850hPaDeg: 260,
  freezingLevelFt: 6000,
  cloudCeilingFt: 3000,
  visibilityKm: 15,
  precipMmHr: 0,
  temp2mC: 9,
  qnhHpa: 1012,
  lightningRisk: 'LOW',
  lightningType: 'NONE',
  status: 'GO',
  statusReason: '',
  ...over,
});

const hour = (models: Partial<Record<string, ModelPointSnapshot>>, waveHeightM: number | null = 1.5): MultiModelHourEntry => ({
  hourIndex: 0,
  hourIso: '2026-11-19T12:00',
  hourLabel: '12:00',
  dayKey: '2026-11-19',
  dayNameShort: 'Thu',
  dayNameFull: 'Thursday',
  dateShort: '19 Nov',
  isNight: false,
  waveHeightM,
  swellPeriodSec: waveHeightM === null ? null : 7,
  swellDirDeg: waveHeightM === null ? null : 240,
  seaSurfaceTempC: waveHeightM === null ? null : 10,
  models: models as MultiModelHourEntry['models'],
});

test('a partial day cannot turn a lone caution or missing model into GO', () => {
  const summary = (models: Partial<Record<string, ModelPointSnapshot>>) =>
    buildContextAwareSevenDaySummaries([hour(models)], 'ukmo_seamless', preset, false, '24h_ops')[0];
  const good = summary({ ukmo_seamless: snap() });
  assert.equal(good.overallStatus, 'GO');
  assert.equal(good.goHoursCount, 1);
  const gap = summary({ ukmo_seamless: snap({ windGust10mKts: 0, missingData: ['gusts'] }) });
  assert.equal(gap.overallStatus, 'CAUTION');
  assert.equal(gap.goHoursCount, 0);
  assert.equal(gap.cautionHoursCount, 1);
  assert.equal(gap.maxGustKts, null);
  assert.equal(gap.plainCause, 'forecast incomplete');
  const absent = summary({});
  assert.equal(absent.overallStatus, 'CAUTION');
  assert.equal(absent.maxGustKts, null);
  assert.equal(absent.minCeilingFt, null);
  assert.equal(absent.minFreezingFt, null);
  assert.match(absent.primaryRiskReason, /NO DATA/);
  // Keep the established policy: one hold hour warns; two make the day HOLD.
  const bad = hour({ ukmo_seamless: snap({ windGust10mKts: 70 }) });
  assert.equal(buildContextAwareSevenDaySummaries([bad], 'ukmo_seamless', preset, false, '24h_ops')[0].overallStatus, 'CAUTION');
  assert.equal(buildContextAwareSevenDaySummaries([bad, { ...bad, hourIndex: 1 }], 'ukmo_seamless', preset, false, '24h_ops')[0].overallStatus, 'HOLD');
});

test('spatial wind bearings wrap through north and leave cancelling/calm bearings undefined', () => {
  const point = (lat: number, dir: number, speed = 20): SpatialWeatherGridPoint => ({
    ...snap(), lat, lon: 0, windSpeed10mKts: speed, windDir10mDeg: dir,
    waveHeightM: null, waveDirDeg: null, seaSurfaceTempC: null,
  });
  const sample = (points: SpatialWeatherGridPoint[]) => interpolateSpotWeatherAtLatLon(60, 0, points, preset)!;
  const north = sample([point(59, 359), point(61, 1)]);
  assert.equal(north.windDir10mDeg, 0);
  assert.equal(north.windSpeed10mKts, 20);
  assert.equal(sample([point(59, 90), point(61, 180)]).windDir10mDeg, 135);
  assert.equal(sample([point(60, 359), point(65, 90)]).windDir10mDeg, 359);
  assert.equal(sample([point(59, 90), point(61, 270)]).windDir10mDeg, null);
  assert.equal(sample([point(60, 120, 0)]).windDir10mDeg, null);
  assert.equal(sample([point(59, 120, 0), point(61, 15)]).windDir10mDeg, 15);
});

test('swell geometry preserves following, beam and wrapped encounter angles', () => {
  const motion = (swellDirDeg: number, vesselHeadingDeg = 0) => computeEstimatedFpsoDeckMotion({
    waveHeightM: 4, swellPeriodSec: 10, swellDirDeg, vesselHeadingDeg,
  });
  const head = motion(0), following = motion(180), beam = motion(90);
  assert.equal(following.encounterAngleDeg, 180);
  assert.equal(beam.encounterAngleDeg, 90);
  assert.equal(following.estPitchRollDeg, head.estPitchRollDeg);
  assert.equal(following.estShrMs, head.estShrMs);
  assert.ok(beam.estPitchRollDeg > following.estPitchRollDeg);
  assert.equal(motion(359, 1).encounterAngleDeg, 2);
  assert.equal(motion(-180, 720).encounterAngleDeg, 180);
  assert.equal(motion(270).estPitchRollDeg, beam.estPitchRollDeg);
  assert.match(following.summaryLabel, /ESTIMATE/);
});

test('an hour with missing forecast values is never GO', () => {
  const ok = evaluateHourWithLimits(snap(), 1.5, 7, false, false, preset, '24h_ops');
  assert.equal(ok.status, 'GO');
  const gap = evaluateHourWithLimits(snap({ missingData: ['wind', 'gusts'] }), 1.5, 7, false, false, preset, '24h_ops');
  assert.equal(gap.status, 'CAUTION');
  assert.match(gap.reason, /NO DATA/);
  // A real limit breach still shows as HOLD even with gaps elsewhere
  const hold = evaluateHourWithLimits(snap({ missingData: ['low cloud'], visibilityKm: 0.5 }), 1.5, 7, false, false, preset, '24h_ops');
  assert.equal(hold.status, 'HOLD');
});

test('no sea data skips the sea-state limit instead of inventing waves', () => {
  const ev = evaluateHourWithLimits(snap(), null, null, false, false, preset, '24h_ops');
  assert.equal(ev.status, 'GO');
  assert.doesNotMatch(ev.reason, /Wave \d/);
  // Shore airport leg of the route: no 6 m sea limit there
  assert.equal(evaluateAirframeLimits(14, 20, 3000, 15, 6000, null, 0, false, preset).status, 'GO');
  assert.equal(evaluateAirframeLimits(14, 20, 3000, 15, 6000, 7, 0, false, preset).status, 'HOLD');
  assert.equal(evaluateAirframeLimits(14, 20, 3000, 15, 6000, null, 0, false, preset, ['sea state']).status, 'CAUTION');
});

test('models with gaps are left out of the 5-model vote', () => {
  const h = hour({
    ukmo_seamless: snap(),
    icon_seamless: snap(),
    ecmwf_ifs025: snap({ missingData: ['wind'] }),
    gfs_seamless: snap({ missingData: ['low cloud'] }),
    gem_seamless: snap(),
  });
  const c = computeFiveModelConsensus(h, false, preset, '24h_ops');
  assert.equal(c.totalModels, 3);
  assert.equal(c.goCount, 3);
  assert.deepEqual(c.noDataModels.sort(), ['ECMWF', 'GFS']);

  const allGaps = computeFiveModelConsensus(
    hour({ ukmo_seamless: snap({ missingData: ['wind'] }) }),
    false,
    preset,
    '24h_ops'
  );
  assert.equal(allGaps.totalModels, 0);
  assert.notEqual(allGaps.consensusStatus, 'GO');
});

test('map card and panel share one evaluation: a red deck estimate turns GO into CAUTION', () => {
  // Search a range of sea states for one where the limits pass but the deck estimate is red
  let found = false;
  for (let hs = 1; hs <= 4.7 && !found; hs += 0.1) {
    for (const period of [6, 7, 8, 9]) {
      // Beam seas: swell from 240 on a vessel heading 150
      const h = { ...hour({}, Number(hs.toFixed(1))), swellPeriodSec: period };
      const override = { vesselHeadingDeg: 150 };
      const plain = evaluateHourWithLimits(snap(), h.waveHeightM, period, true, true, preset, '24h_ops', override);
      const full = evaluateFacilityHour({
        snap: snap(),
        hour: h,
        isNight: true,
        isFpso: true,
        isSemiSub: false,
        preset,
        flightOpsMode: '24h_ops',
        customOverride: override,
      });
      if (plain.status === 'GO' && full.deckMotion?.deckLightStatus === 'RED') {
        assert.equal(full.status, 'CAUTION');
        assert.equal(full.deckMotionRaisesCaution, true);
        found = true;
        break;
      }
      if (plain.status === 'GO' && full.deckMotion?.deckLightStatus === 'AMBER') assert.equal(full.status, 'CAUTION');
      if (full.deckMotion?.deckLightStatus === 'GREEN') assert.equal(full.status, plain.status);
    }
  }
  assert.ok(found, 'expected at least one sea state where only the deck estimate is red');
  // No sea data: no deck estimate at all
  const none = evaluateFacilityHour({
    snap: snap(),
    hour: hour({}, null),
    isNight: false,
    isFpso: true,
    isSemiSub: false,
    preset,
    flightOpsMode: '24h_ops',
  });
  assert.equal(none.deckMotion, null);
});

test('map spot readout ignores points with gaps and shows no waves over land', () => {
  const base: SpatialWeatherGridPoint = {
    lat: 56,
    lon: -4,
    windSpeed10mKts: 10,
    windDir10mDeg: 200,
    windGust10mKts: 15,
    windSpeed950hPaKts: 15,
    windDir950hPaDeg: 210,
    windSpeed850hPaKts: 20,
    windDir850hPaDeg: 220,
    freezingLevelFt: 5000,
    cloudCeilingFt: 3000,
    visibilityKm: 20,
    waveHeightM: null,
    waveDirDeg: null,
    seaSurfaceTempC: null,
  };
  const land = interpolateSpotWeatherAtLatLon(56, -4, [base, { ...base, lat: 56.1, windSpeed10mKts: 99, missingData: ['wind'] }], preset);
  assert.ok(land);
  assert.equal(land.waveHeightM, null);
  assert.equal(land.windSpeed10mKts, 10);
  assert.equal(interpolateSpotWeatherAtLatLon(56, -4, [{ ...base, missingData: ['wind'] }], preset), null);
});

test('a gap in one value only hides the map layers that use it', async () => {
  const { gridPointUsableForLayer } = await import('../src/services/multiModelWeatherService.ts');
  const lowCloudGap = { missingData: ['low cloud', 'dew point'] };
  assert.equal(gridPointUsableForLayer(lowCloudGap, 'triggered_lightning'), true);
  assert.equal(gridPointUsableForLayer(lowCloudGap, 'wind_surface'), true);
  assert.equal(gridPointUsableForLayer(lowCloudGap, 'go_nogo_matrix'), false);
  assert.equal(gridPointUsableForLayer({ missingData: ['temperature'] }, 'triggered_lightning'), false);
  assert.equal(gridPointUsableForLayer({ missingData: ['wind'] }, 'wind_950hpa'), false);
  assert.equal(gridPointUsableForLayer({}, 'go_nogo_matrix'), true);
});

test('simple view gives a plain answer and plain words', async () => {
  const { plainDayAnswer, plainCauseForHour, buildContextAwareSevenDaySummaries } = await import(
    '../src/utils/solarAndMetUtils.ts'
  );
  const { ukLocalTime, windWords, seaWords } = await import('../src/utils/plainWords.ts');
  assert.deepEqual(plainDayAnswer({ overallStatus: 'GO', plainCause: 'strong wind' }), {
    headline: 'Likely to fly',
    cause: null,
  });
  assert.equal(plainDayAnswer({ overallStatus: 'HOLD', plainCause: 'low cloud or fog' }).cause, 'low cloud or fog');
  const limits = evaluateHourWithLimits(snap(), 1.5, 7, false, false, preset, '24h_ops').limits;
  assert.equal(plainCauseForHour(snap(), 1.5, 'NO-GO (DAY ARA Minima): Ceiling 100 ft', limits), 'low cloud or fog');
  assert.equal(plainCauseForHour(snap({ windGust10mKts: 50 }), 1.5, 'CAUTION (DAY): Gusts 50 kt', limits), 'strong wind');
  assert.equal(plainCauseForHour(snap(), null, 'NO DATA: the forecast has no wind', limits), 'forecast incomplete');

  // Day summary names the cause in plain words
  const windy = snap({ windSpeed10mKts: 55, windGust10mKts: 70 });
  const hours = [9, 10, 11, 12].map((hr, i) => ({
    ...hour({ ukmo_seamless: windy }),
    hourIndex: i,
    hourIso: `2026-11-19T${hr}:00`,
    hourLabel: `${String(hr).padStart(2, '0')}:00`,
  }));
  const [day] = buildContextAwareSevenDaySummaries(hours, 'ukmo_seamless', preset, false, '24h_ops');
  assert.equal(day.overallStatus, 'HOLD');
  assert.equal(day.plainCause, 'strong wind');
  assert.equal(day.coversDaytime, true);

  assert.equal(ukLocalTime('2026-11-19T12:00'), '12:00');
  assert.equal(ukLocalTime('2026-07-01T12:00'), '13:00');
  assert.equal(windWords(10), 'Light wind');
  assert.equal(seaWords(null, true), 'Not at sea');
});

test('sourced icing, visibility and fog rules replace the old rules of thumb', async () => {
  const { assessIcing, HOFO_MIN_VISIBILITY_NIGHT_KM, deriveEffectiveLimits } = await import(
    '../src/utils/solarAndMetUtils.ts'
  );
  // SPA.HOFO.130: 800 m day, 1,500 m night
  assert.equal(deriveEffectiveLimits(preset, false, false, '24h_ops').minVisibilityKm, 0.8);
  assert.equal(deriveEffectiveLimits(preset, true, false, '24h_ops').minVisibilityKm, HOFO_MIN_VISIBILITY_NIGHT_KM);
  // CAA Paper 96009 band: 0 to -10 C in cloud
  const base = { freezingLevelFt: 1500, cloudCeilingFt: 1200, precipMmHr: 0, fullIceProtection: false };
  assert.equal(assessIcing({ ...base, transitTempC: -3 }).level, 'CAUTION');
  assert.equal(assessIcing({ ...base, transitTempC: 2 }).level, 'NONE');
  assert.equal(assessIcing({ ...base, transitTempC: -14 }).level, 'NONE');
  assert.equal(assessIcing({ ...base, transitTempC: -3, cloudCeilingFt: 4000 }).level, 'NONE');
  // No ice-free layer below: HOLD, unless the type has full ice protection
  assert.equal(assessIcing({ ...base, freezingLevelFt: 600, transitTempC: -4 }).level, 'HOLD');
  assert.equal(assessIcing({ ...base, freezingLevelFt: 600, transitTempC: -4, fullIceProtection: true }).level, 'CAUTION');
  // No transit temperature: freezing level below the transit level stands in
  assert.equal(assessIcing({ ...base, transitTempC: null }).level, 'CAUTION');
  // A long swell alone no longer raises CAUTION; the deck motion estimate handles it
  assert.equal(evaluateHourWithLimits(snap(), 3, 12, false, true, preset, '24h_ops').status, 'GO');
});

test('no low cloud is shown as such, not as a measured 5,000 ft', async () => {
  const { formatCeilingFt } = await import('../src/utils/solarAndMetUtils.ts');
  assert.equal(formatCeilingFt(5000), 'no low cloud (5,000+ ft)');
  assert.equal(formatCeilingFt(1200), '1,200 ft');
  assert.equal(formatCeilingFt(null), 'no data');
  // No wave period: no deck estimate is made from a guessed period
  const noPeriod = evaluateFacilityHour({
    snap: snap(),
    hour: { ...hour({}, 3), swellPeriodSec: null },
    isNight: false,
    isFpso: true,
    isSemiSub: false,
    preset,
    flightOpsMode: '24h_ops',
  });
  assert.equal(noPeriod.deckMotion, null);
});
