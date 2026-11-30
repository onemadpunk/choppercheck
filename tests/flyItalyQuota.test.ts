import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchRegion, createFlightSourceState } from '../relay/src/relay';

test('unverified or Free FlyItaly allowances use conservative intervals; verified feeder allowance enables five seconds', async () => {
  for (const [minute, month, expected] of [[undefined,undefined,1],['30','300000',1],['300','10000000',2]] as const) {
    const state = createFlightSourceState();
    let now = 1_800_000_000_000, calls = 0;
    const fetcher = (async (input: any) => {
      if (!String(input).includes('flyitalyadsb')) return new Response('', {status:503});
      calls++;
      return Response.json({now,ac:[]}, {headers: minute ? {'X-FIA-Limit-Per-Min':minute, 'X-FIA-Quota-Month':month!} : {}});
    }) as typeof fetch;
    await fetchRegion('north-sea', {FLYITALY_API_KEY:'fake'}, {fetch:fetcher,flightState:state,now:()=>now});
    now += 6_000;
    await fetchRegion('north-sea', {FLYITALY_API_KEY:'fake'}, {fetch:fetcher,flightState:state,now:()=>now});
    assert.equal(calls,expected);
    if (expected === 1) {
      now += 35_000;
      await fetchRegion('north-sea', {FLYITALY_API_KEY:'fake'}, {fetch:fetcher,flightState:state,now:()=>now});
      assert.equal(calls,2);
    }
  }
});
