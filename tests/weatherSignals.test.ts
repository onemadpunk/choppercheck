import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OBSERVED_LIGHTNING_COLOUR, observedLightningPresentation, weatherSignalPresentation, sampleWeatherSignal, WEATHER_SIGNAL_STYLES, type WeatherSignalSample } from '../src/utils/weatherSignals';
import { AIRFRAME_PRESETS, interpolateSpotWeatherAtLatLon } from '../src/services/multiModelWeatherService';
import type { SpatialWeatherGridPoint } from '../src/types/radar';

test('triggered conditions, natural thunderstorms, showers and observed strikes have distinct identities', () => {
  const types = ['TRIGGERED_WINTER','NATURAL_TS','CONVECTIVE_SHOWER'] as const;
  const signals = types.map(lightningType => weatherSignalPresentation({lightningType,lightningRisk:'MODERATE'}));
  assert.equal(new Set([...signals.map(signal => signal.colour), OBSERVED_LIGHTNING_COLOUR]).size,4);
  assert.deepEqual(signals.map(signal => signal.kind), ['triggered','thunderstorm','showers']);
  assert.match(signals[0].label,/Triggered/);
  assert.match(signals[1].label,/Natural thunderstorm/);
  assert.doesNotMatch(signals[2].label,/lightning/i);
  for (const lightningType of types) {
    const caution = weatherSignalPresentation({lightningType,lightningRisk:'MODERATE'});
    const high = weatherSignalPresentation({lightningType,lightningRisk:'HIGH'});
    assert.equal(caution.colour,high.colour);
    assert.ok(high.opacity > caution.opacity);
  }
});

test('missing classification remains unclassified and a low signal does not paint a green safe area', () => {
  assert.equal(weatherSignalPresentation({lightningRisk:'HIGH'}).kind,'unclassified');
  assert.doesNotMatch(weatherSignalPresentation({lightningRisk:'HIGH',lightningType:'NONE'}).label,/triggered/i);
  assert.equal(weatherSignalPresentation({lightningRisk:'LOW',lightningType:'NONE'}).opacity,0);
});

test('observed strike age changes opacity without turning it into a forecast category', () => {
  assert.equal(observedLightningPresentation(1).colour,observedLightningPresentation(25).colour);
  assert.ok(observedLightningPresentation(1).opacity > observedLightningPresentation(25).opacity);
});

test('categorical shading fades between types without inventing colours or a hard rectangular edge', () => {
  const samples: WeatherSignalSample[] = [
    { lat: 56, lon: -4, kind: 'triggered', opacity: 0.42 },
    { lat: 56, lon: -2, kind: 'thunderstorm', opacity: 0.28 },
  ];
  const core = sampleWeatherSignal(56, -4, samples);
  const edge = sampleWeatherSignal(56, -3.06, samples);
  const boundary = sampleWeatherSignal(56, -3, samples);
  assert.ok(core.a > 0.4);
  assert.ok(edge.a > 0 && edge.a < core.a);
  assert.equal(boundary.a, 0);
  for (let lon = -4; lon <= -2; lon += 0.05) {
    const result = sampleWeatherSignal(56, lon, samples);
    assert.deepEqual([result.r, result.g, result.b], WEATHER_SIGNAL_STYLES[result.kind].rgb);
  }
  assert.equal(sampleWeatherSignal(60, -4, samples).a, 0);
  assert.ok(sampleWeatherSignal(57.5, -4, [samples[0]]).a < core.a);
});

test('no-signal samples fade active shading and never become a green safe field', () => {
  const samples: WeatherSignalSample[] = [
    { lat: 56, lon: -4, kind: 'showers', opacity: 0.28 },
    { lat: 56, lon: -2, kind: 'none', opacity: 0 },
  ];
  assert.ok(sampleWeatherSignal(56, -4, samples).a > 0);
  assert.equal(sampleWeatherSignal(56, -2, samples).a, 0);
  assert.equal(sampleWeatherSignal(56, -3, samples).a, 0);
  assert.equal(sampleWeatherSignal(56, -4, []).a, 0);
});

test('a cold unclassified grid point never acquires a triggered-lightning cause at the map cursor', () => {
  const point: SpatialWeatherGridPoint = {
    lat:56,lon:-4,windSpeed10mKts:10,windDir10mDeg:200,windGust10mKts:15,
    windSpeed950hPaKts:15,windDir950hPaDeg:210,windSpeed850hPaKts:20,windDir850hPaDeg:220,
    freezingLevelFt:2000,cloudCeilingFt:3000,visibilityKm:20,waveHeightM:null,waveDirDeg:null,
    seaSurfaceTempC:null,lightningRisk:'HIGH',
  };
  const result = interpolateSpotWeatherAtLatLon(56,-4,[point],AIRFRAME_PRESETS.S92)!;
  assert.equal(result.lightningRisk,'HIGH');
  assert.equal(result.lightningType,'NONE');
  assert.equal(weatherSignalPresentation(result).kind,'unclassified');
  for (const lightningType of ['TRIGGERED_WINTER','NATURAL_TS','CONVECTIVE_SHOWER'] as const) {
    assert.equal(interpolateSpotWeatherAtLatLon(56,-4,[{...point,lightningType}],AIRFRAME_PRESETS.S92)!.lightningType,lightningType);
  }
});
