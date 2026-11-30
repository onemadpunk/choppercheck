// Read-only production probes. No provider keys or private receiver addresses are needed.
// node scripts/audit-live.mjs --direct --output docs/audits/2026-11-30-live.json
import { execFileSync } from 'node:child_process';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Usage: node scripts/audit-live.mjs [--direct] [--output FILE]');
  console.log('--direct makes one public North Sea request to each of airplanes.live, adsb.fi and adsb.lol.');
  process.exit(0);
}
const outputIndex = args.indexOf('--output');
if (outputIndex >= 0 && (!args[outputIndex + 1] || args[outputIndex + 1].startsWith('--'))) {
  throw new Error('--output requires a filename');
}
const relay = 'https://choppercheck-relay.one-mad-punk.workers.dev';
const site = 'https://choppercheck.com';
const report = {
  startedAt: new Date().toISOString(),
  commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  node: process.version,
  scope: 'Point-in-time HTTP probes; success does not prove complete reception or browser rendering.',
  directRequested: args.includes('--direct'),
  probes: [],
};
const finite = (v) => typeof v === 'number' && Number.isFinite(v);
const epoch = (v) => finite(v) ? (v < 1e12 ? v * 1000 : v) : null;
const ageSeconds = (v) => finite(v) ? Math.round((Date.now() - v) / 1000) : null;
const helicopter = (a) => a.category === 'A7' || /^(S92|S76|A139|A169|A189|H160|H175|H225|AS32|AS50|AS55|AS65|EC35|EC45|EC55|EC75|EH10)$/.test(a.t || '');
const recent = (a, time) => finite(a.lat) && finite(a.lon) && finite(a.seen_pos)
  && a.seen_pos >= 0 && time !== null && Date.now() - (time - a.seen_pos * 1000) <= 45_000
  && time <= Date.now() + 30_000;

function traffic(data) {
  const feeds = Array.isArray(data.feeds) ? data.feeds : [data];
  return {
    source: data.source ?? null,
    feedAvailable: data.feedAvailable ?? null,
    feeds: feeds.map((feed) => {
      const ac = Array.isArray(feed.ac) ? feed.ac : Array.isArray(feed.aircraft) ? feed.aircraft : [];
      const time = epoch(feed.now);
      return {
        source: feed.source ?? null,
        snapshotAgeSeconds: ageSeconds(time),
        aircraft: ac.length,
        positionsUnder45Seconds: ac.filter((a) => recent(a, time)).length,
        freshHelicopters: ac.filter((a) => helicopter(a) && recent(a, time)).map((a) => ({
          hex: a.hex, registration: a.r ?? null, callsign: (a.flight || '').trim(),
          type: a.t ?? null, positionAgeSeconds: Math.round((Date.now() - (time - a.seen_pos * 1000)) / 1000),
        })),
      };
    }),
  };
}

async function probe(name, url, summarise = (data) => data) {
  const started = Date.now();
  const result = { name, url, checkedAt: new Date().toISOString() };
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(20_000),
      headers: { Accept: 'application/json,text/html', 'User-Agent': 'ChopperCheck read-only audit (choppercheck.com)' },
    });
    result.status = response.status;
    result.ok = response.ok;
    result.cors = response.headers.get('access-control-allow-origin');
    result.retryAfter = response.headers.get('retry-after');
    result.cacheAgeSeconds = response.headers.get('age');
    const body = await response.text();
    if (response.ok) {
      let data;
      try { data = JSON.parse(body); } catch { data = body; }
      result.summary = summarise(data);
    }
  } catch (error) {
    result.ok = false;
    result.error = error.message;
  }
  result.elapsedMs = Date.now() - started;
  report.probes.push(result);
  console.log(`${result.status ?? 'ERROR'} ${name} (${result.elapsedMs} ms)`);
  return result;
}

await probe('site', site, (html) => ({
  title: typeof html === 'string' ? html.match(/<title>(.*?)<\/title>/s)?.[1] : null,
  assets: typeof html === 'string' ? [...html.matchAll(/(?:src|href)="([^"]*\/assets\/[^"]+)"/g)].map((m) => m[1]) : [],
}));
await probe('pwa-manifest', `${site}/manifest.webmanifest`, (data) => ({ name: data.name, startUrl: data.start_url, icons: data.icons?.length }));
await probe('relay-health-before', `${relay}/health`);
// The application deliberately requests regions separately; keep that contract here too.
for (const region of ['north-sea', 'uk-ireland', 'south-uk']) {
  await probe(`flights-${region}`, `${relay}/api/flights?regions=${region}`, traffic);
}
await probe('sumburgh-weather', `${relay}/api/weather?lat=59.88&lon=-1.30&icao=EGPB`, (data) => ({
  currentWeatherTime: data.weather?.current?.time ?? null,
  weatherFields: Object.keys(data.weather?.current ?? {}),
  marineTime: data.marine?.current?.time ?? null,
  metars: Array.isArray(data.metar) ? data.metar.map((m) => ({ icao: m.icaoId, observedAt: m.obsTime, raw: m.rawOb, taf: Boolean(m.rawTaf) })) : [],
}));
await probe('glen-lyon-five-model-sample', `${relay}/api/om/forecast?latitude=60.3589&longitude=-4.0652&hourly=wind_speed_10m,wind_gusts_10m,temperature_2m,cloud_cover_low&models=ukmo_seamless,icon_seamless,ecmwf_ifs025,gfs_seamless,gem_seamless&wind_speed_unit=kn&forecast_days=7`, (data) => ({
  hours: data.hourly?.time?.length ?? 0,
  firstHour: data.hourly?.time?.[0],
  fields: Object.fromEntries(Object.entries(data.hourly ?? {}).filter(([key]) => key !== 'time').map(([key, values]) => [key, Array.isArray(values) ? values.filter(finite).length : 0])),
}));
await probe('glen-lyon-marine', `${relay}/api/om/marine?latitude=60.3589&longitude=-4.0652&hourly=wave_height,wave_period&forecast_days=7`, (data) => ({
  hours: data.hourly?.time?.length ?? 0,
  waveHeightValues: data.hourly?.wave_height?.filter(finite).length ?? 0,
  wavePeriodValues: data.hourly?.wave_period?.filter(finite).length ?? 0,
}));
const registry = await readFile(new URL('../src/data/installationsAndAirports.ts', import.meta.url), 'utf8');
const mmsis = [...new Set([...registry.matchAll(/mmsi:\s*['"](\d{9})['"]/g)].map((m) => m[1]))];
await probe('mobile-rigs', `${relay}/api/rigs?mmsis=${mmsis.join(',')}`, (data) => ({
  configured: data.configured, requested: mmsis.length, sources: data.sources,
  fixes: Object.entries(data.positions ?? {}).map(([mmsi, fix]) => ({ mmsi, source: fix.source, ageSeconds: ageSeconds(fix.updatedAt) })),
}));
await probe('offshore-buoys', `${relay}/api/buoys`, (data) => {
  const stations = Array.isArray(data.stations) ? data.stations : [];
  return {
    source: data.source, stations: stations.length,
    under6Hours: stations.filter((s) => finite(s.observedAt) && Date.now() - s.observedAt <= 6 * 3600_000).length,
    reportingWaves: stations.filter((s) => finite(s.waveHeightM)).length,
    reportingWind: stations.filter((s) => finite(s.windSpeedKts)).length,
  };
});
await probe('glen-lyon-nearby-vessels', `${relay}/api/vessels?lat=60.359&lon=-4.065`, (data) => ({
  configured: data.configured, sources: data.sources,
  vessels: (data.vessels ?? []).map((v) => ({ name: v.name, role: v.role, source: v.source, ageSeconds: ageSeconds(v.updatedAt) })),
}));
if (args.includes('--direct')) {
  await probe('direct-airplanes.live', 'https://api.airplanes.live/v2/point/58.7/-0.5/250', traffic);
  await probe('direct-adsb.fi', 'https://opendata.adsb.fi/api/v3/lat/58.7/lon/-0.5/dist/250', traffic);
  await probe('direct-adsb.lol-no-key', 'https://api.adsb.lol/v2/point/58.7/-0.5/250', traffic);
}
await probe('relay-health-after', `${relay}/health`);
report.completedAt = new Date().toISOString();
if (outputIndex >= 0) {
  const target = resolve(args[outputIndex + 1]);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, JSON.stringify(report, null, 2) + '\n');
  console.log(`Saved ${target}`);
} else {
  console.log(JSON.stringify(report, null, 2));
}
// Transport errors are a failed audit run. An empty/partial successful response still needs review.
process.exitCode = report.probes.some((p) => !p.ok) ? 1 : 0;
