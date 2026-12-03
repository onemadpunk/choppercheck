import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyQueryDelay, monthEnd, areaForRegion, OFFSHORE_AREAS } from '../relay/src/offshoreBudget';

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

test('quota-consuming queries are scoped to offshore views; adjacent shore bases and Norwegian offshore rigs remain inside the rectangles', () => {
  assert.equal(areaForRegion('south-uk'), null);
  assert.equal(areaForRegion('uk-ireland'), null);
  assert.equal(areaForRegion('north-sea'), 'north-sea');
  const ns = OFFSHORE_AREAS['north-sea'], no = OFFSHORE_AREAS['norwegian-sea'];
  assert.ok(ns.west <= -4.1 && ns.north >= 60.4); // West of Shetland
  assert.ok(ns.south <= 57.2 && ns.west <= -2.2); // Aberdeen ground context
  assert.ok(no.south <= 65.3 && no.north >= 66.1 && no.east >= 8.1); // Heidrun/Norne area
});
