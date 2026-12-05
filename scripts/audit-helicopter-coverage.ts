// Bounded, read-only regional comparison. No keys, FR24 monitoring or concurrency/load testing.
import { writeFile, access } from 'node:fs/promises';
import { resolve, relative } from 'node:path';
import { normalizeTraffic } from '../src/services/radarService';
import { applyAircraftReference } from '../src/services/aircraftDirectory';
import { INSTALLATIONS_AND_AIRPORTS } from '../src/data/installationsAndAirports';
import { REGIONS } from '../relay/src/relay';
const args = process.argv.slice(2), arg = (name: string, fallback: string) => args.includes(name) ? args[args.indexOf(name) + 1] : fallback;
if (args.includes('--help')) {
  console.log('npx tsx scripts/audit-helicopter-coverage.ts --output FILE [--samples 1..3] [--interval 30..60]'); process.exit(0);
}
const count = Number(arg('--samples', '3')), interval = Number(arg('--interval', '30'));
if (!Number.isInteger(count) || count < 1 || count > 3 || !Number.isFinite(interval) || interval < 30 || interval > 60)
  throw new Error('Use 1–3 samples with 30–60 seconds between samples');
const output = resolve(arg('--output', 'tmp/helicopter-coverage.json'));
if (relative(process.cwd(), output).startsWith('..')) throw new Error('Output must stay in this checkout');
try { await access(output); throw new Error('Output already exists; choose a new audit filename'); }
catch (error: any) { if (error?.code !== 'ENOENT') throw error; }
const relay = 'https://choppercheck-relay.one-mad-punk.workers.dev';
const facility = INSTALLATIONS_AND_AIRPORTS.find(f => f.code === 'GL') ?? INSTALLATIONS_AND_AIRPORTS[0];
const report: any = { startedAt: new Date().toISOString(), scope: 'Three or fewer paired GET samples of our feeds. Missing inputs and incomplete reception cannot establish universal absence. No FR24 comparison or browser rendering claim.', samples: [] };
async function read(url: string) {
  const checkedAt = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(12_000), headers: { Accept: 'application/json' } });
    return { checkedAt, status: response.status, body: response.ok ? await response.json() : null };
  } catch { return { checkedAt, status: 0, body: null }; }
}
let directAt = 0;
for (let index = 0; index < count; index++) {
  const sample: any = { checkedAt: new Date().toISOString(), utcPriorityWindow: new Date().getUTCHours() >= 5 && new Date().getUTCHours() < 19, regions: [] };
  for (const id of ['north-sea', 'norway-central']) {
    const region = REGIONS[id];
    const wait = directAt + 1100 - Date.now(); if (wait > 0) await new Promise(r => setTimeout(r, wait));
    directAt = Date.now();
    const [shared, direct] = await Promise.all([
      read(relay + '/api/flights?regions=' + id),
      read(`https://api.airplanes.live/v2/point/${region.lat}/${region.lon}/${region.radiusNm}`),
    ]);
    const now = Date.now(), feeds = [...(shared.body?.feeds ?? (shared.body?.ac ? [shared.body] : [])),
      ...(direct.body?.ac ? [{ ...direct.body, source: 'airplanes.live (direct)' }] : [])];
    const normalized = feeds.map(f => {
      try { return { source: f.source, rows: normalizeTraffic(f, facility, now).map(a => applyAircraftReference(a)), valid: true }; }
      catch { return { source: f.source, rows: [], valid: false }; }
    });
    // Identity may be supplied by a different feed from the freshest position.
    const heliHexes = new Set(normalized.flatMap(f => f.rows.filter(a => a.isRotary).map(a => a.hex)));
    const helis = [...heliHexes].map(hex => {
      const observations = normalized.flatMap(f => f.rows.filter(a => a.hex === hex).map(a => ({ source: f.source, flight: a })));
      const freshest = observations.reduce((best, row) => row.flight.observedAt! > best.flight.observedAt! ? row : best);
      const identity = observations.find(row => row.flight.isRotary)!.flight;
      return { hex, callsign: freshest.flight.callsign, registration: identity.registration, type: identity.typeCode,
        onGround: !!freshest.flight.onGround, reportAgeSeconds: Math.round((now - freshest.flight.observedAt!) / 1000),
        freshestSource: freshest.source, sources: [...new Set(observations.map(o => o.source))],
        reportedAt: new Date(freshest.flight.observedAt!).toISOString() };
    });
    sample.regions.push({ region: id, relayHttp: shared.status, directHttp: direct.status,
      partial: shared.body?.partial ?? null,
      feeds: normalized.map(f => ({ source: f.source, valid: f.valid, freshPositions: f.rows.length,
        helicopterPositions: f.rows.filter(a => heliHexes.has(a.hex)).length,
        onlySourceForHelicopters: helis.filter(h => h.sources.length === 1 && h.sources[0] === f.source).map(h => h.callsign) })),
      airborneHelicopters: helis.filter(h => !h.onGround), groundHelicopters: helis.filter(h => h.onGround) });
  }
  report.samples.push(sample);
  console.log(JSON.stringify({ sample: index + 1, at: sample.checkedAt, regions: sample.regions.map((r: any) => ({ region: r.region,
    airborne: r.airborneHelicopters.length, ground: r.groundHelicopters.length,
    unique: r.feeds.filter((f: any) => f.onlySourceForHelicopters.length).map((f: any) => ({ source: f.source, callsigns: f.onlySourceForHelicopters })) })) }));
  if (index + 1 < count) await new Promise(r => setTimeout(r, interval * 1000));
}
const health = await read(relay + '/health');
const trial = health.body?.flightPool?.radixwaveTrial;
report.completedAt = new Date().toISOString();
report.collector = { status: trial?.status, mode: trial?.nightScout?.mode, reservedUnits: trial?.reservedUnits,
  unitCeiling: trial?.unitCeiling, freePlanVerifiedAt: trial?.freePlanVerifiedAt,
  // These are provider-reported whitelisted headers already exposed by the relay, never keys.
  flyItalyQuota: health.body?.flightPool?.lastResult?.flyitalyadsb?.quota };
await writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log('Saved ' + relative(process.cwd(), output));
