import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyQueryDelay, radixwaveQueryPlan, monthEnd, areaForRegion, OFFSHORE_AREAS } from '../relay/src/offshoreBudget';

test('daytime priority stays within a free monthly allowance in 28, 29 and 31-day months', () => {
  for (const date of ['2026-12-01','2027-02-01','2028-02-01']) {
    let now = Date.parse(date + 'T00:00:00Z'), used = 0, last = now;
    const end = monthEnd(now);
    while (now < end && used < 24000) {
      last = now; used++;
      now += monthlyQueryDelay(now, 24000 - used);
    }
    assert.ok(used <= 24000);
    assert.ok(last > end - 86400_000, 'queries remain available in the final day');
  }
  const day = monthlyQueryDelay(Date.parse('2026-12-04T12:00:00Z'), 23000);
  const night = monthlyQueryDelay(Date.parse('2026-12-04T22:00:00Z'), 23000);
  assert.ok(day >= 75000 && night >= 600000);
  assert.ok(monthlyQueryDelay(Date.parse('2026-12-04T12:00:00Z'), 5000) > day);
});

test('unused elapsed-month allocation funds faster daytime queries without spending future allocation', () => {
  const now = Date.parse('2026-12-04T13:00:00Z');
  const idle = radixwaveQueryPlan(now, 23994 - 28, 23994);
  assert.equal(idle.burst, true);
  assert.equal(idle.delayMs, 10000);
  assert.ok(idle.unusedReleasedUnits > 2500);
  const depleted = radixwaveQueryPlan(now, 23994 - 3000, 23994, true);
  assert.equal(depleted.burst, false);
  assert.ok(depleted.delayMs >= 75000);
  assert.equal(radixwaveQueryPlan(Date.parse('2026-12-04T22:00:00Z'), 23000, 24000, true).burst, false);
  assert.equal(radixwaveQueryPlan(now, 0, 23994, true).burst, false);
});

test('continuous demand and idle-then-burst demand preserve late-month quota in 28, 29 and 31-day months', () => {
  for (const date of ['2026-12-01', '2027-02-01', '2028-02-01']) {
    const start = Date.parse(date + 'T00:00:00Z'), end = monthEnd(start);
    for (const idleDays of [0, 3, 10]) {
      let now = start + idleDays * 86400_000, used = 0, burst = false, last = now, fast = 0;
      while (now < end && used < 24000) {
        last = now; used++;
        const plan = radixwaveQueryPlan(now, 24000 - used, 24000, burst);
        burst = plan.burst; if (burst) fast++;
        now += plan.delayMs;
      }
      assert.ok(used <= 24000);
      assert.ok(last > end - 86400_000, 'the last day retains requests');
      if (idleDays > 0) assert.ok(fast > 0);
    }
  }
});

test('quota-consuming queries are scoped to offshore views; adjacent shore bases and Norwegian offshore rigs remain inside the rectangles', () => {
  assert.equal(areaForRegion('south-uk'), null);
  assert.equal(areaForRegion('uk-ireland'), null);
  assert.equal(areaForRegion('north-sea'), 'north-sea');
  const ns = OFFSHORE_AREAS['north-sea'], no = OFFSHORE_AREAS['norwegian-sea'];
  assert.ok(ns.west <= -4.1 && ns.north >= 60.4); // West of Shetland
  assert.ok(ns.south <= 57.2 && ns.west <= -2.2); // Aberdeen ground context
  assert.ok(no.south <= 65.3 && no.north >= 66.1 && no.east >= 8.1); // Heidrun/Norne area
});

test('night scouting and follow-up spend only released surplus, then return to weighted pacing', () => {
  const now = Date.parse('2026-12-04T22:00:00Z');
  assert.equal(radixwaveQueryPlan(now, 23500, 24000, false, { nightScout: true }).delayMs, 60_000);
  assert.equal(radixwaveQueryPlan(now, 23500, 24000, false,
    { nightScout: true, additionalHelicopter: true }).delayMs, 10_000);
  assert.ok(radixwaveQueryPlan(now, 20000, 24000, true,
    { nightScout: true, additionalHelicopter: true }).delayMs >= 600_000);
  for (const date of ['2026-12-01', '2027-02-01', '2028-02-01']) for (const idleDays of [0, 3, 10]) {
    const start = Date.parse(date + 'T00:00:00Z'), end = monthEnd(start);
    let time = start + idleDays * 86400_000, used = 0, last = time, burst = false;
    while (time < end && used < 24000) {
      last = time; used++;
      const plan = radixwaveQueryPlan(time, 24000 - used, 24000, burst,
        { nightScout: true, additionalHelicopter: true });
      burst = plan.burst; time += plan.delayMs;
    }
    assert.ok(used <= 24000); assert.ok(last > end - 86400_000);
  }
});
