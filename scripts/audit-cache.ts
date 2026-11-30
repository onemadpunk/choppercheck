// Local simulation only: no network calls and no real API credentials.
// npx tsx scripts/audit-cache.ts
import { handle, resetCooldowns } from '../relay/src/relay';

const now = Date.now();
let flyItalyCalls = 0;
let totalCalls = 0;
const deps = {
  now: () => now,
  fetch: (async (input: string | URL | Request) => {
    totalCalls++;
    if (String(input).includes('api.flyitalyadsb.com')) flyItalyCalls++;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return Response.json({ now, ac: [] });
  }) as typeof fetch,
};
const env = { FLYITALY_API_KEY: 'audit-only-fake-key' };
const request = () => new Request('https://relay.example/api/flights?regions=north-sea');

resetCooldowns();
const cold = await Promise.all(Array.from({ length: 100 }, () => handle(request(), env, deps)));
const coldResult = { visitors: 100, successful: cold.filter((r) => r.ok).length, flyItalyCalls, totalCalls };
flyItalyCalls = 0;
totalCalls = 0;
const warm = await Promise.all(Array.from({ length: 100 }, () => handle(request(), env, deps)));
const warmResult = { visitors: 100, successful: warm.filter((r) => r.ok).length, flyItalyCalls, totalCalls };

resetCooldowns();
let weatherCalls = 0;
const weatherDeps = {
  now: () => now,
  fetch: (async (input: string | URL | Request) => {
    weatherCalls++;
    return String(input).includes('latitude=61')
      ? new Response('', { status: 429, headers: { 'Retry-After': '60' } })
      : Response.json({ hourly: { time: ['2026-11-30T12:00'], temperature_2m: [10] } });
  }) as typeof fetch,
};
const forecast = (lat: number) => new Request(`https://relay.example/api/om/forecast?latitude=${lat}&longitude=-4&hourly=temperature_2m`);
const initialForecastStatus = (await handle(forecast(60), {}, weatherDeps)).status;
const rateLimitedOtherForecastStatus = (await handle(forecast(61), {}, weatherDeps)).status;
const cachedForecastDuringCooldownStatus = (await handle(forecast(60), {}, weatherDeps)).status;
console.log(JSON.stringify({
  checkedAt: new Date().toISOString(),
  scope: 'Mocked local requests in one Worker instance; no production load, no edge cache, no real credentials.',
  coldCache: coldResult,
  warmCache: warmResult,
  weatherCacheDuringProviderCooldown: {
    initialForecastStatus,
    rateLimitedOtherForecastStatus,
    cachedForecastDuringCooldownStatus,
    upstreamCalls: weatherCalls,
    expectedCachedForecastStatus: 200,
    cacheWasReused: cachedForecastDuringCooldownStatus === 200,
  },
}, null, 2));
