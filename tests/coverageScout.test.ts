import test from 'node:test';
import assert from 'node:assert/strict';
import { additionalScoutHelicopters } from '../src/services/coverageScout';
import { coverageHint } from '../relay/src/coverageHint';
import { fetchRegionSnapshot, resetDirectCooldown } from '../src/services/radarService';

const now = Date.parse('2026-12-04T22:00:00Z');
const heli = { hex: '4082a1', t: 'EC45', lat: 60, lon: -1, alt_baro: 2000, seen_pos: 2 };
const feed = (source: string, ac = [heli], stamp = now) => ({ source, ac, now: stamp });
test('scout compares all fresh inputs including direct Airplanes, with seconds or milliseconds timestamps', () => {
  assert.deepEqual(additionalScoutHelicopters([feed('radixwave'), feed('flyitalyadsb', [])], now), ['4082a1']);
  assert.deepEqual(additionalScoutHelicopters([feed('radixwave'), feed('airplanes.live', [heli], now / 1000)], now), []);
  assert.deepEqual(additionalScoutHelicopters([feed('radixwave'), feed('adsbhub', [heli], now - 50_000)], now), ['4082a1']);
  assert.deepEqual(additionalScoutHelicopters([feed('radixwave'), feed('radixwave')], now), ['4082a1']);
});
test('ground, stale, future, unknown-altitude and fixed-wing reports never trigger airborne follow-up', () => {
  for (const row of [{ ...heli, alt_baro: 'ground' }, { ...heli, seen_pos: 46 }, { ...heli, alt_baro: undefined },
    { ...heli, t: 'A320' }, { ...heli, type: 'adsb_icao_nt' }, { ...heli, lat: 100 }]) {
    assert.deepEqual(additionalScoutHelicopters([feed('radixwave', [row as any])], now), []);
  }
  assert.deepEqual(additionalScoutHelicopters([feed('radixwave', [heli], now + 10_000)], now), []);
  assert.deepEqual(additionalScoutHelicopters([feed('radixwave', [{ ...heli, t: '', category: 'A7' } as any])], now), ['4082a1']);
});
test('control endpoint bounds payloads and accepts only own-site browser origins and offshore regions', async () => {
  let calls = 0;
  const request = (body: string, origin = 'https://choppercheck.com') => new Request('https://relay/api/coverage-hint',
    { method: 'POST', headers: { Origin: origin }, body });
  const report = async () => { calls++; return 1; };
  const good = await coverageHint(request(JSON.stringify({ region: 'north-sea', hexes: ['4082a1'] })), report);
  assert.equal(good.status, 200); assert.equal(good.headers.get('Cache-Control'), 'no-store');
  assert.equal((await good.json()).accepted, 1);
  assert.equal((await coverageHint(request('x'.repeat(4097)), report)).status, 413);
  assert.equal((await coverageHint(request('{}', 'https://unrelated.example'), report)).status, 403);
  for (const body of [{ region: 'uk-ireland', hexes: ['4082a1'] }, { region: 'north-sea', hexes: ['invented'] },
    { region: 'north-sea', hexes: Array(251).fill('4082a1') }]) {
    assert.equal((await coverageHint(request(JSON.stringify(body)), report)).status, 400);
  }
  assert.equal(calls, 1);
  assert.equal((await coverageHint(new Request('https://relay/api/coverage-hint', { method: 'OPTIONS',
    headers: { Origin: 'https://choppercheck.com' } }), report)).status, 204);
});
test('browser nominates only Radixwave identifiers after direct-feed comparison; abort and repeat polls send no extra control requests', async () => {
  for (const present of [true, false]) {
    resetDirectCooldown(); const posts: any[] = [];
    const mock = (async (url: any, init?: RequestInit) => {
      if (String(url).includes('coverage-hint')) { posts.push(JSON.parse(String(init?.body))); return Response.json({ accepted: 1 }); }
      return Response.json(String(url).includes('airplanes.live') ? feed('airplanes.live', present ? [heli] : []) : { feeds: [feed('radixwave')], source: 'radixwave' });
    }) as typeof fetch;
    await fetchRegionSnapshot('north-sea', new AbortController().signal, mock, now);
    assert.deepEqual(posts, present ? [] : [{ region: 'north-sea', hexes: ['4082a1'] }]);
    await fetchRegionSnapshot('north-sea', new AbortController().signal, mock, now + 5_000);
    assert.equal(posts.length, present ? 0 : 1);
    const aborted = new AbortController(); aborted.abort();
    await fetchRegionSnapshot('north-sea', aborted.signal, mock, now + 30_000);
    assert.equal(posts.length, present ? 0 : 1);
  }
});
