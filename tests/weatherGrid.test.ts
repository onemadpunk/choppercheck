import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEATHER_GRID_LATITUDES, WEATHER_GRID_POINTS, WEATHER_MAP_BOUNDS, WEATHER_FLOW_BOUNDS } from '../src/data/weatherGrid';
import { sampleWeatherSignal } from '../src/utils/weatherSignals';
import { fetchSpatialWeatherGrid } from '../src/services/multiModelWeatherService';
import { resetWeatherFetch } from '../src/services/weatherFetch';

test('Ireland gets genuine background samples within the existing 48-location request size', () => {
  assert.equal(WEATHER_GRID_POINTS.length, 48);
  assert.equal(new Set(WEATHER_GRID_POINTS.map(p => `${p.lat},${p.lon}`)).size, 48);
  const northernLons = [-6, -4.2, -2.5, -1, 0.6, 2.4];
  for (const lat of WEATHER_GRID_LATITUDES.filter(lat => lat > 55)) {
    assert.deepEqual(WEATHER_GRID_POINTS.filter(p => p.lat === lat).map(p => p.lon), northernLons);
  }
  const signals = WEATHER_GRID_POINTS.map(p => ({ ...p, kind: 'triggered' as const, opacity: 0.42 }));
  // West/south/north/east coastal extents and inland: no blank western cutoff.
  for (const [lat, lon] of [[51.4, -10.7], [53.5, -10.2], [55.4, -8.3], [55.2, -5.5], [52, -6.3], [53.4, -8]]) {
    assert.ok(lat >= WEATHER_MAP_BOUNDS.south && lat <= WEATHER_MAP_BOUNDS.north);
    assert.ok(lon >= WEATHER_MAP_BOUNDS.west && lon <= WEATHER_MAP_BOUNDS.east);
    assert.ok(lon >= WEATHER_FLOW_BOUNDS.west && lon <= WEATHER_FLOW_BOUNDS.east);
    assert.ok(sampleWeatherSignal(lat, lon, signals).a > 0.2, `${lat},${lon} lacks supported shading`);
  }
});

test('grid fetching sends 48 real coordinates and reuses the seven-day answer when changing hour', async () => {
  const realFetch = globalThis.fetch;
  const requests: URL[] = [];
  resetWeatherFetch(null);
  globalThis.fetch = (async input => {
    const url = new URL(String(input));
    requests.push(url);
    const points = url.searchParams.get('latitude')!.split(',');
    return new Response(JSON.stringify(points.map(() => ({ hourly: { time: ['2026-12-04T00:00', '2026-12-04T01:00'] } }))), {status: 200});
  }) as typeof fetch;
  try {
    const first = await fetchSpatialWeatherGrid('ukmo_seamless', '2026-12-04T00:00');
    const count = requests.length;
    const nextHour = await fetchSpatialWeatherGrid('ukmo_seamless', '2026-12-04T01:00');
    assert.equal(first.length, 48);
    assert.equal(nextHour.length, 48);
    assert.equal(requests.length, count);
    assert.ok(count >= 2 && count <= 4); // Atmosphere, marine and existing visibility backups.
    for (const url of requests) {
      const lats = url.searchParams.get('latitude')!.split(',').map(Number);
      const lons = url.searchParams.get('longitude')!.split(',').map(Number);
      assert.equal(lats.length, 48);
      assert.deepEqual(lats.map((lat, i) => ({lat, lon:lons[i]})), WEATHER_GRID_POINTS);
      assert.equal(url.searchParams.get('forecast_days'), '7');
    }
    assert.ok(first.some(p => p.lon === -10.5));
    assert.ok(first.every(p => p.missingData?.includes('wind')), 'Missing provider fields must remain missing');
  } finally {
    globalThis.fetch = realFetch;
    resetWeatherFetch(null);
  }
});
