import test from 'node:test';
import assert from 'node:assert/strict';
import { handle, resetCooldowns } from '../relay/src/relay';
import { decodeBlitzortungFrame, parseBlitzortungStrike } from '../src/services/lightningService';

const NOW = 1_800_000_000_000;
const snapshot = (n = 2) => ({ now: NOW - 1000, ac: [
  { hex: 'abc123', lat: 57.1, lon: 1.2, seen_pos: 1, t: 'S92', category: 'A7' },
  { hex: 'tower1', lat: 57.1, lon: 1.2, seen_pos: 1, t: 'TWR' },
  { hex: 'old111', lat: 57.1, lon: 1.2, seen_pos: 300 },
].slice(0, n + 1) });

function fakeFetch(routes: Record<string, () => Response>, calls: { url: string; headers: any }[] = []) {
  return (async (input: any, init?: any) => {
    const url = String(input);
    calls.push({ url, headers: init?.headers });
    const host = new URL(url).hostname;
    const route = routes[host];
    return route ? route() : new Response('down', { status: 503 });
  }) as typeof fetch;
}
const ok = (body: unknown) => () => new Response(JSON.stringify(body), { status: 200 });
const req = (path: string) => new Request('https://relay.example' + path);

test('uses adsb.fi and filters towers and stale positions', async () => {
  resetCooldowns();
  const res = await handle(req('/api/flights?regions=north-sea'), {}, { fetch: fakeFetch({ 'opendata.adsb.fi': ok(snapshot()) }), now: () => NOW });
  const body: any = await res.json();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(body.source, 'adsb.fi');
  assert.deepEqual(body.feeds[0].ac.map((a: any) => a.hex), ['abc123']);
  assert.equal(body.feeds[0].now, NOW - 1000);
});

test('falls back to airplanes.live, then FlyItalyADSB with the key, when earlier sources rate-limit', async () => {
  resetCooldowns();
  const limited = () => new Response('slow down', { status: 429, headers: { 'Retry-After': '30' } });
  const calls: any[] = [];
  const res = await handle(req('/api/flights?regions=uk-ireland'), { FLYITALY_API_KEY: 'test-key' }, {
    fetch: fakeFetch({ 'opendata.adsb.fi': limited, 'api.airplanes.live': limited, 'api.flyitalyadsb.com': ok(snapshot()) }, calls), now: () => NOW });
  const body: any = await res.json();
  assert.equal(body.source, 'flyitalyadsb');
  assert.match(body.attribution, /CC BY-SA 4\.0/);
  const fia = calls.find(c => c.url.includes('flyitalyadsb'));
  assert.equal(fia.headers['X-Api-Key'], 'test-key');
  assert.ok(fia.url.includes('/lat/54.2/lon/-5.8/dist/250'));
  // The key never appears in the answer.
  assert.ok(!JSON.stringify(body).includes('test-key'));
});

test('skips FlyItalyADSB when no key is set and rejects stale snapshots', async () => {
  resetCooldowns();
  const calls: any[] = [];
  const stale = ok({ now: NOW - 120_000, ac: [] });
  const res = await handle(req('/api/flights?regions=south-uk'), {}, {
    fetch: fakeFetch({ 'opendata.adsb.fi': stale, 'api.airplanes.live': stale, 'api.adsb.lol': ok(snapshot()) }, calls), now: () => NOW });
  assert.equal(((await res.json()) as any).source, 'adsb.lol');
  assert.ok(!calls.some(c => c.url.includes('flyitalyadsb')));
});

test('a cooled-down source is skipped on the next request', async () => {
  resetCooldowns();
  const calls: any[] = [];
  const routes = { 'opendata.adsb.fi': () => new Response('', { status: 429, headers: { 'Retry-After': '60' } }), 'api.airplanes.live': ok(snapshot()) };
  await handle(req('/api/flights?regions=north-sea'), {}, { fetch: fakeFetch(routes, calls), now: () => NOW });
  calls.length = 0;
  await handle(req('/api/flights?regions=north-sea'), {}, { fetch: fakeFetch(routes, calls), now: () => NOW + 5000 });
  assert.ok(!calls.some(c => c.url.includes('adsb.fi')));
});

test('all sources down gives 503 with Retry-After; bad region gives 400', async () => {
  resetCooldowns();
  const res = await handle(req('/api/flights?regions=north-sea'), { FLYITALY_API_KEY: 'k' }, { fetch: fakeFetch({}), now: () => NOW });
  assert.equal(res.status, 503);
  assert.equal(res.headers.get('Retry-After'), '10');
  assert.equal((await handle(req('/api/flights?regions=north-sea,uk-ireland'), {}, { fetch: fakeFetch({}) })).status, 400);
});

test('weather returns forecast, marine and METAR in the shape the site reads', async () => {
  const calls: any[] = [];
  const res = await handle(req('/api/weather?lat=57.20&lon=-2.20&icao=egpd'), {}, { fetch: fakeFetch({
    'api.open-meteo.com': ok({ current: { time: 1, wind_speed_10m: 20 } }),
    'marine-api.open-meteo.com': ok({ current: { time: 1, wave_height: 2.5 } }),
    'aviationweather.gov': ok([{ icaoId: 'EGPD', rawOb: 'EGPD 271950Z 24015KT 9999 FEW020 08/03 Q1002', fltCat: 'VFR', obsTime: 1 }]),
  }, calls) });
  const body: any = await res.json();
  assert.equal(body.weather.current.wind_speed_10m, 20);
  assert.equal(body.marine.current.wave_height, 2.5);
  assert.equal(body.metar[0].icaoId, 'EGPD');
  assert.ok(calls.some(c => c.url.includes('ids=EGPD')));
  assert.equal((await handle(req('/api/weather?lat=x&lon=1'), {}, { fetch: fakeFetch({}) })).status, 400);
});

test('when both full-coverage sources fail, FlyItalyADSB and adsb.lol are combined as separate feeds', async () => {
  resetCooldowns();
  const blocked = () => new Response('blocked', { status: 403 });
  const res = await handle(req('/api/flights?regions=north-sea'), { FLYITALY_API_KEY: 'k' }, { fetch: fakeFetch({
    'opendata.adsb.fi': blocked, 'api.airplanes.live': blocked,
    'api.flyitalyadsb.com': ok(snapshot()), 'api.adsb.lol': ok({ now: NOW - 3000, ac: [{ hex: 'def456', lat: 58, lon: 1, seen_pos: 2 }] }),
  }), now: () => NOW });
  const body: any = await res.json();
  assert.equal(body.source, 'flyitalyadsb + adsb.lol');
  assert.equal(body.partial, true);
  assert.deepEqual(body.unavailableSources, ['adsb.fi', 'airplanes.live']);
  assert.deepEqual(body.feeds.map((f: any) => [f.source, f.now, f.ac.length]), [['flyitalyadsb', NOW - 1000, 1], ['adsb.lol', NOW - 3000, 1]]);
  const health: any = await (await handle(req('/health'), {}, { fetch: fakeFetch({}) })).json();
  assert.equal(health.lastResult['adsb.fi'].result, 'HTTP 403');
  assert.equal(health.lastResult['adsb.lol'].result, 'ok, 1 aircraft');
  assert.ok(!JSON.stringify(health).includes('"k"'));
});

test('passes Open-Meteo requests through once and serves repeats from memory', async () => {
  resetCooldowns();
  const calls: any[] = [];
  const deps = { fetch: fakeFetch({ 'api.open-meteo.com': ok({ hourly: { time: ['t'] } }) }, calls), now: () => NOW };
  const path = '/api/om/forecast?latitude=57.1,58.2&longitude=1.2,1.5&hourly=wind_speed_10m';
  const first = await handle(req(path), {}, deps);
  const second = await handle(req(path), {}, deps);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.deepEqual(await second.json(), { hourly: { time: ['t'] } });
  assert.equal(second.headers.get('Access-Control-Allow-Origin'), '*');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.open-meteo.com/v1/forecast?latitude=57.1,58.2&longitude=1.2,1.5&hourly=wind_speed_10m');
});

test('routes marine requests to the marine API and refuses other paths', async () => {
  resetCooldowns();
  const calls: any[] = [];
  const deps = { fetch: fakeFetch({ 'marine-api.open-meteo.com': ok({ hourly: {} }) }, calls), now: () => NOW };
  assert.equal((await handle(req('/api/om/marine?latitude=57&longitude=1&hourly=wave_height'), {}, deps)).status, 200);
  assert.equal(calls[0].url.startsWith('https://marine-api.open-meteo.com/v1/marine?'), true);
  assert.equal((await handle(req('/api/om/archive?latitude=57'), {}, deps)).status, 404);
  assert.equal((await handle(req('/api/om/forecast'), {}, deps)).status, 400);
});

test('simultaneous cold edge requests reuse one answer, even with an asynchronous cache miss', async () => {
  resetCooldowns();
  const calls: any[] = [];
  const deps = { fetch: fakeFetch({ 'api.flyitalyadsb.com': ok(snapshot()) }, calls), now: () => NOW,
    cache: { async match() { await new Promise(resolve => setTimeout(resolve, 5)); return undefined; }, async put() {} },
  };
  const results = await Promise.all(Array.from({ length: 100 }, () => handle(req('/api/flights?regions=north-sea'), { FLYITALY_API_KEY: 'fake' }, deps)));
  for (const response of results) assert.equal((await response.json()).source, 'flyitalyadsb');
  assert.equal(calls.filter(call => call.url.includes('flyitalyadsb')).length, 1);
});

test('one rate-limited forecast does not hide another forecast already in the cache', async () => {
  resetCooldowns();
  const calls: any[] = [];
  const deps = { now: () => NOW, fetch: fakeFetch({ 'api.open-meteo.com': () =>
    calls.length === 1 ? ok({ hourly: { time: ['t'] } })() : new Response('', { status: 429 }) }, calls) };
  const cached = '/api/om/forecast?latitude=60&longitude=-4';
  assert.equal((await handle(req(cached), {}, deps)).status, 200);
  assert.equal((await handle(req('/api/om/forecast?latitude=61&longitude=-4'), {}, deps)).status, 503);
  assert.deepEqual(await (await handle(req(cached), {}, deps)).json(), { hourly: { time: ['t'] } });
  assert.equal(calls.length, 2);
});

test('cache storage failures do not discard a successful pooled feed', async () => {
  resetCooldowns();
  const response = await handle(req('/api/flights?regions=north-sea'), {}, {
    now: () => NOW, fetch: fakeFetch({ 'opendata.adsb.fi': ok(snapshot()) }),
    cache: { async match() { return undefined; }, async put() { throw new Error('cache full'); } },
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).source, 'adsb.fi');
});

test('when Open-Meteo says slow down, answers busy without asking again for a minute', async () => {
  resetCooldowns();
  const calls: any[] = [];
  let now = NOW;
  const deps = { fetch: fakeFetch({ 'api.open-meteo.com': () => new Response('limit', { status: 429 }) }, calls), now: () => now };
  const a = await handle(req('/api/om/forecast?latitude=1&longitude=1'), {}, deps);
  const b = await handle(req('/api/om/forecast?latitude=2&longitude=2'), {}, deps);
  assert.equal(a.status, 503);
  assert.equal(b.status, 503);
  assert.equal(calls.length, 1);
  now += 61_000;
  await handle(req('/api/om/forecast?latitude=3&longitude=3'), {}, deps);
  assert.equal(calls.length, 2);
});

test('pools every source that answers, and asks adsb.lol at most every 40 s per region', async () => {
  resetCooldowns();
  const calls: any[] = [];
  const routes = {
    'opendata.adsb.fi': ok(snapshot()), 'api.airplanes.live': () => new Response('', { status: 403 }),
    'api.flyitalyadsb.com': ok({ now: NOW - 500, ac: [{ hex: 'fia111', lat: 59, lon: 1, seen_pos: 1 }] }),
    'api.adsb.lol': ok({ now: NOW - 2000, ac: [{ hex: 'lol222', lat: 59, lon: 1, seen_pos: 1 }] }),
  };
  const body: any = await (await handle(req('/api/flights?regions=north-sea'), { FLYITALY_API_KEY: 'k', ADSB_LOL_API_KEY: 'feeder-test-key' }, { fetch: fakeFetch(routes, calls), now: () => NOW })).json();
  assert.equal(body.source, 'adsb.fi + flyitalyadsb + adsb.lol');
  assert.deepEqual(body.feeds.map((f: any) => f.source), ['adsb.fi', 'flyitalyadsb', 'adsb.lol']);
  calls.length = 0;
  const again: any = await (await handle(req('/api/flights?regions=north-sea'), { FLYITALY_API_KEY: 'k', ADSB_LOL_API_KEY: 'feeder-test-key' }, { fetch: fakeFetch(routes, calls), now: () => NOW + 20_000 })).json();
  assert.ok(!calls.some(c => c.url.includes('adsb.lol')));
  assert.ok(again.feeds.some((f: any) => f.source === 'adsb.lol')); // reused, still under 45 s old
  calls.length = 0;
  await handle(req('/api/flights?regions=north-sea'), { FLYITALY_API_KEY: 'k', ADSB_LOL_API_KEY: 'feeder-test-key' }, { fetch: fakeFetch(routes, calls), now: () => NOW + 41_000 });
  assert.ok(calls.some(c => c.url.includes('adsb.lol')));
});

test('anonymous adsb.lol collection respects its smaller allowance and never presents ten-minute-old positions as fresh', async () => {
  resetCooldowns();
  const calls: any[] = [];
  const routes = { 'api.adsb.lol': ok(snapshot()), 'opendata.adsb.fi': ok(snapshot()) };
  await handle(req('/api/flights?regions=north-sea'), {}, { fetch: fakeFetch(routes, calls), now: () => NOW });
  const afterMinute: any = await (await handle(req('/api/flights?regions=north-sea'), {}, {
    fetch: fakeFetch({ ...routes, 'opendata.adsb.fi': ok({ now: NOW + 61_000, ac: [] }) }, calls), now: () => NOW + 61_000,
  })).json();
  assert.equal(calls.filter(call => call.url.includes('adsb.lol')).length, 1);
  assert.ok(!afterMinute.feeds.some((feed: any) => feed.source === 'adsb.lol'));
  await handle(req('/api/flights?regions=north-sea'), {}, { fetch: fakeFetch(routes, calls), now: () => NOW + 601_000 });
  assert.equal(calls.filter(call => call.url.includes('adsb.lol')).length, 2);
});

test('/api/rigs returns unconfigured empty positions quietly and rejects bad MMSIs', async () => {
  resetCooldowns();
  const emptyRes = await handle(req('/api/rigs?mmsis=232020225,310766000'), {}, { fetch: fakeFetch({}), now: () => NOW });
  assert.equal(emptyRes.status, 200);
  const body: any = await emptyRes.json();
  assert.deepEqual(body, { ok: true, configured: false, sources: [], positions: {} });

  assert.equal((await handle(req('/api/rigs'), {}, { fetch: fakeFetch({}) })).status, 400);
  assert.equal((await handle(req('/api/rigs?mmsis=not-a-number'), {}, { fetch: fakeFetch({}) })).status, 400);
  assert.equal((await handle(req('/api/rigs?mmsis=12345'), {}, { fetch: fakeFetch({}) })).status, 400);
});

test('/api/rigs fetches BarentsWatch OAuth2 + positions, filters out-of-bounds, caches 30 min, and hides secrets', async () => {
  resetCooldowns();
  const calls: any[] = [];
  const routes = {
    'id.barentswatch.no': ok({ access_token: 'bw-secret-token', expires_in: 3600 }),
    'live.ais.barentswatch.no': ok([
      { mmsi: 232020225, latitude: 61.64123, longitude: 1.50123, speedOverGround: 0.1, courseOverGround: 180, msgtime: '2026-11-30T10:00:00Z' },
      { mmsi: 310766000, latitude: 10.0, longitude: -70.0, msgtime: '2026-11-30T10:00:00Z' }, // out of North Sea bounds
    ]),
  };
  const env = { BARENTSWATCH_CLIENT_ID: 'bw-id-123', BARENTSWATCH_CLIENT_SECRET: 'bw-sec-456' };
  const first = await handle(req('/api/rigs?mmsis=310766000,232020225'), env, { fetch: fakeFetch(routes, calls), now: () => NOW });
  assert.equal(first.status, 200);
  const body: any = await first.json();
  assert.equal(body.ok, true);
  assert.equal(body.configured, true);
  assert.deepEqual(body.sources, ['BarentsWatch AIS']);
  assert.equal(body.positions['232020225'].lat, 61.64123);
  assert.equal(body.positions['232020225'].lon, 1.50123);
  assert.equal(body.positions['232020225'].source, 'BarentsWatch AIS');
  assert.equal(body.positions['310766000'], undefined);
  assert.ok(!JSON.stringify(body).includes('bw-secret-token'));
  assert.ok(!JSON.stringify(body).includes('bw-sec-456'));
  assert.equal(calls.length, 2);

  // Order-normalized cache hit within 30 minutes does not call upstream again
  calls.length = 0;
  const second = await handle(req('/api/rigs?mmsis=232020225,310766000'), env, { fetch: fakeFetch(routes, calls), now: () => NOW + 10 * 60_000 });
  assert.equal(second.status, 200);
  assert.equal(calls.length, 0);
  assert.equal(((await second.json()) as any).positions['232020225'].lat, 61.64123);
});

test('/api/buoys parses live UK Met Office / WMO NDBC observations, keeps MM as null, and caches 15 min', async () => {
  resetCooldowns();
  const sampleNdbc = [
    '#STN       LAT      LON  YYYY MM DD hh mm WDIR WSPD   GST WVHT  DPD APD MWD   PRES  PTDY  ATMP  WTMP  DEWP  VIS   TIDE',
    '#text      deg      deg    yr mo da hr mn degT  m/s   m/s    m  sec sec degT   hPa   hPa  degC  degC  degC  nmi     ft',
    '63115   61.600    1.300  2026 11 30 10 00  240 10.0  15.0  3.4    8  MM   MM 1004.2  -1.2   7.5   9.8   5.1   MM     MM',
    '64046   60.538   -4.922  2026 11 30 10 00   MM   MM    MM  4.2   10  MM   MM  998.5    MM    MM  10.1    MM   MM     MM',
    '41001   34.700  -72.700  2026 11 30 10 00  180  8.0  10.0  1.8    7  MM   MM 1015.0    MM  20.0  22.0    MM   MM     MM',
  ].join('\n');
  const calls: any[] = [];
  const routes = {
    'www.ndbc.noaa.gov': () => new Response(sampleNdbc, { status: 200 }),
  };

  const first = await handle(req('/api/buoys'), {}, { fetch: fakeFetch(routes, calls), now: () => NOW });
  assert.equal(first.status, 200);
  const body: any = await first.json();
  assert.equal(body.ok, true);
  assert.equal(body.stations.length, 2);
  const magnus = body.stations.find((s: any) => s.id === '63115');
  assert.equal(magnus.name, 'Magnus AWS (NNS)');
  assert.equal(magnus.windSpeedKts, 19); // 10.0 m/s -> 19 kt
  assert.equal(magnus.windGustKts, 29);  // 15.0 m/s -> 29 kt
  assert.equal(magnus.waveHeightM, 3.4);
  assert.equal(magnus.wavePeriodSec, 8);
  assert.equal(magnus.pressureHpa, 1004.2);
  assert.equal(magnus.visibilityNm, null);

  const k7 = body.stations.find((s: any) => s.id === '64046');
  assert.equal(k7.name, 'K7 Buoy (West of Shetland)');
  assert.equal(k7.windSpeedKts, null); // MM preserved as null, never fabricated
  assert.equal(k7.waveHeightM, 4.2);
  assert.equal(calls.length, 1);

  // Cached for 15 minutes
  calls.length = 0;
  const second = await handle(req('/api/buoys'), {}, { fetch: fakeFetch(routes, calls), now: () => NOW + 5 * 60_000 });
  assert.equal(second.status, 200);
  assert.equal(calls.length, 0);
});

test('/api/vessels validates coordinates, handles unconfigured quietly, fetches ERRV/Supply vessels, and caches 5 min', async () => {
  resetCooldowns();
  assert.equal((await handle(req('/api/vessels?lat=20&lon=1'), {}, { fetch: fakeFetch({}) })).status, 400);
  assert.equal((await handle(req('/api/vessels?lat=abc&lon=1'), {}, { fetch: fakeFetch({}) })).status, 400);

  const unconf = await handle(req('/api/vessels?lat=57.75&lon=0.91'), {}, { fetch: fakeFetch({}), now: () => NOW });
  assert.equal(unconf.status, 200);
  assert.deepEqual(await unconf.json(), { ok: true, configured: false, sources: [], vessels: [] });

  const calls: any[] = [];
  const routes = {
    'id.barentswatch.no': ok({ access_token: 'bw-vessel-secret', expires_in: 3600 }),
    'live.ais.barentswatch.no': ok([
      { mmsi: 235001234, name: 'GRAMPIAN FORTRESS', shipType: 51, latitude: 57.76, longitude: 0.92, speedOverGround: 1.4, courseOverGround: 120, trueHeading: 118, msgtime: '2026-11-30T10:00:00Z' },
      { mmsi: 257112233, name: 'SKANDI VIKING', shipType: 52, latitude: 57.78, longitude: 0.95, speedOverGround: 6.2, courseOverGround: 45, trueHeading: 511, msgtime: '2026-11-30T10:00:00Z' },
    ]),
  };
  const env = { BARENTSWATCH_CLIENT_ID: 'bw-id', BARENTSWATCH_CLIENT_SECRET: 'bw-secret' };
  const first = await handle(req('/api/vessels?lat=57.75&lon=0.91'), env, { fetch: fakeFetch(routes, calls), now: () => NOW });
  assert.equal(first.status, 200);
  const body: any = await first.json();
  assert.equal(body.configured, true);
  assert.equal(body.vessels.length, 2);
  assert.equal(body.vessels[0].name, 'GRAMPIAN FORTRESS');
  assert.equal(body.vessels[0].role, 'ERRV / Standby');
  assert.equal(body.vessels[0].headingDeg, 118);
  assert.equal(body.vessels[1].role, 'Offshore Supply');
  assert.equal(body.vessels[1].headingDeg, null); // AIS 511 means unavailable
  assert.ok(!JSON.stringify(body).includes('bw-vessel-secret'));
  assert.ok(!JSON.stringify(body).includes('bw-secret'));

  // Cached 5 min
  calls.length = 0;
  const second = await handle(req('/api/vessels?lat=57.75&lon=0.91'), env, { fetch: fakeFetch(routes, calls), now: () => NOW + 2 * 60_000 });
  assert.equal(second.status, 200);
  assert.equal(calls.length, 0);
});

test('Blitzortung lightning parser decodes valid UK/North Sea strikes and filters out-of-bounds or invalid frames', () => {
  const validJson = JSON.stringify({ time: 1_764_500_000_000_000_000, lat: 57.7512, lon: 0.9123 });
  const parsed = parseBlitzortungStrike(validJson);
  assert.ok(parsed);
  assert.equal(parsed!.lat, 57.7512);
  assert.equal(parsed!.lon, 0.9123);
  assert.equal(parsed!.timeMs, 1_764_500_000_000);

  // Out-of-bounds strike (Mediterranean) must be filtered out
  assert.equal(parseBlitzortungStrike(JSON.stringify({ time: 1_764_500_000_000_000_000, lat: 38.5, lon: 15.2 })), null);
  assert.equal(parseBlitzortungStrike('not-valid-json'), null);
  assert.equal(decodeBlitzortungFrame(''), '');
});
