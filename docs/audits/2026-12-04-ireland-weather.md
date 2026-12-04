# Ireland background-weather coverage, 4 December 2026

The user requested weather shading across the whole of Ireland after their
screenshots showed aircraft farther west than the fixed background grid.
Baseline: weather-event presentation release `aea90ff`, PR #49.

## Scope and cost

- Keep **48 forecast locations**, the same requested fields/models, seven-day
  horizon and existing cache/refresh behaviour. There are no extra regional
  requests, paid tiers, keys or subscriptions.
- Spread the three southern rows (51.5, 53.3 and 55.0 north) across longitudes
  -10.5, -8.0, -5.4, -2.8, -0.2 and 2.4. These are actual queried model points,
  not an enlarged canvas filled from the previous eastern points.
- Retain all five northern rows and their original six longitudes, preserving
  the North Sea/West of Shetland background sampling.
- The tradeoff is wider east-west sample spacing in the southern UK/Ireland
  rows. This remains a broad pattern, not a detailed storm-cell forecast.
  Location and route forecasts continue to query their own points.
- Extend the western display/flow bounds to -12 and spawn flow particles
  across the supported area, so the Atlantic coast is no longer cut off.
  Northern Norway coverage is not expanded by this change.
- The raw-grid cache key is versioned so the new coordinates cannot reuse an
  old grid under a model-only key.

The upstream request shape has the **same weighted-cost inputs per refresh**
as before (location count, fields, models and duration). This avoids increasing
the cost to implement Ireland. It does not establish an absolute global usage
cap: the existing weather relay is still an exact-query edge cache with
same-instance deduplication, and browser direct fallback still exists. A
larger or denser grid would still need the global budget work described in
the [weather-event report](2026-12-04-weather-events.md). No paid access is
selected, enabled or required by this implementation.

## Verification

Two unit cases verify the 48 unique points, unchanged northern rows, supported
Irish coastal/inland extents, actual multi-location query coordinates, missing
field labels and reuse of the seven-day result when changing hour.

The isolated weather smoke additionally selects UK/IRE, hides overlay boxes
and checks actual canvas pixels at western/southern/northern Irish locations
against synthetic weather. Its screenshot was inspected. It uses fixtures,
not real conditions, and never changes the user's browser preferences.

TypeScript, hook-order lint, all **180 tests** and the production build passed.
Weather pixel/legend smoke passed on phone and desktop with the Irish coastal
checks and 320px overflow check. Crew smoke passed 18 checks on each viewport;
the normal phone/desktop site and weather smoke passed. Existing Vite warnings
remain.

Released in [PR #50](https://github.com/onemadpunk/choppercheck/pull/50),
merge `ba36c6b`. [CI](https://github.com/onemadpunk/choppercheck/actions/runs/47424192262)
and [Pages](https://github.com/onemadpunk/choppercheck/actions/runs/47424777421)
passed. At 21:07 UTC public HTTP verification matched the expected local
JS/CSS filenames and confirmed the versioned Ireland grid and event key in
the served bundle. The user's shared browser was not used. See the
[release receipt](2026-12-04-ireland-weather-release.json).
