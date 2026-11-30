import test from 'node:test';
import assert from 'node:assert/strict';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { HelideckWeatherPanel } from '../src/components/HelideckWeatherPanel.tsx';
import { resolveHeliAdminStopCode } from '../src/data/installationsAndAirports.ts';
import { WEATHER_MODELS_META } from '../src/services/multiModelWeatherService.ts';
import type { ModelPointSnapshot, MultiModelHourEntry } from '../src/types/radar.ts';

const noop = () => {};
const shore = resolveHeliAdminStopCode('EGPB')!;

for (const scenario of [
  { name: 'calm', gust: 20, ceiling: 1800, visibility: 15, waves: 2.4 },
  { name: 'rough sea and red estimated deck motion', gust: 48, ceiling: 1200, visibility: 8, waves: 6.4 },
  { name: 'high gusts with calm sea', gust: 65, ceiling: 1800, visibility: 15, waves: 1.8 },
  { name: 'low cloud and poor visibility', gust: 22, ceiling: 150, visibility: 0.5, waves: 1.8 },
  { name: 'missing atmospheric values', gust: 20, ceiling: 1800, visibility: 15, waves: 2.4,
    missingData: ['wind', 'gusts', 'low cloud', 'visibility'] },
]) {
  test(`weather panel does not select a transfer or rescue method: ${scenario.name}`, () => {
    const snapshot: ModelPointSnapshot = {
      modelId: 'ukmo_seamless', modelShortName: 'UKMO UKV', resolutionLabel: '2 km',
      windSpeed10mKts: 14, windDir10mDeg: 240, windGust10mKts: scenario.gust,
      windSpeed950hPaKts: 20, windDir950hPaDeg: 250, temp950hPaC: 5,
      windSpeed850hPaKts: 25, windDir850hPaDeg: 260, freezingLevelFt: 6000,
      cloudCeilingFt: scenario.ceiling, visibilityKm: scenario.visibility,
      precipMmHr: 0, temp2mC: 9, qnhHpa: 1012, status: 'GO', statusReason: '',
      missingData: scenario.missingData,
    };
    const hour: MultiModelHourEntry = {
      hourIndex: 0, hourIso: '2026-11-30T12:00', hourLabel: '12:00', dayKey: '2026-11-30',
      dayNameShort: 'Mon', dayNameFull: 'Monday', dateShort: '30 Nov', isNight: false,
      waveHeightM: scenario.waves, swellPeriodSec: 14, swellDirDeg: 240, seaSurfaceTempC: 8.5,
      models: Object.fromEntries(WEATHER_MODELS_META.map(model => [model.id, {
        ...snapshot, modelId: model.id, modelShortName: model.shortName,
      }])) as MultiModelHourEntry['models'],
    };
    for (const code of ['GL', 'FC', 'EGPB', 'ARRAN']) {
      const facility = resolveHeliAdminStopCode(code)!;
      assert.ok(facility, code);
      const html = renderToStaticMarkup(createElement(HelideckWeatherPanel, {
        facility, shoreBaseFacility: shore, availableShoreBases: [shore],
        onChangeShoreBaseCode: noop, weather: null, loading: false, onRefresh: noop,
        airframePresetId: 'S92', onChangeAirframePresetId: noop,
        weatherModelId: 'ukmo_seamless', onChangeWeatherModelId: noop,
        weatherOverlayMode: 'off', onChangeWeatherOverlayMode: noop, onSwitchToMapWithOverlay: noop,
        hourlyForecast: [hour], selectedHourIdx: 0, onChangeSelectedHourIdx: noop,
        corridorWaypoints: [], ensembleLoading: false, flightOpsMode: '24h_ops',
        onChangeFlightOpsMode: noop, onChangeCustomOverride: noop, viewMode: 'detailed',
      }));
      assert.match(html, /Routine crew changes/, code);
      assert.match(html, /check your helicopter operator/, code);
      assert.match(html, /SAR winching is not a routine alternative for getting home/, code);
      assert.doesNotMatch(html, /TRANSFER MODE|WINCH TRANSFER MORE LIKELY|DECK LANDING WEATHER WITHIN LIMITS|AUTO.HOVER|CLOUD.BREAK|APPROACH FROM BELOW CLOUD BASE|SAR Scramble/, code);
      assert.match(html, /reference distances and rough flight times/, code);
    }
  });
}
