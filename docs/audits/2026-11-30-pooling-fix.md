# Shared collection and verified directory repairs

Implementation and local validation: 30 November 2026. This follow-up repairs specific findings from the [baseline audit](2026-11-30.md); the [factual review](2026-11-30-factual-review.md) distinguishes the remaining accuracy work. Deployment status must be checked separately from local test results.

## Changes

- Aircraft requests go through the one named `FlightPool` Durable Object (`all-regions-v1`). Its per-region in-flight promises combine simultaneous cold requests across edge Workers. The outer Worker still uses its short memory/edge cache, but cannot bypass an unavailable coordinator and start uncoordinated collection.
- Successful or failed collections are retained for five seconds inside the coordinator. Completed answers, source cooldowns, source reuse state and next request slots persist in SQLite. Different regions reserve separated request slots for adsb.fi and airplanes.live. Source timestamps remain unchanged.
- adsb.lol is collected at most every 40 seconds per region with the configured feeder key (6,480 requests/day for three continuously active regions), or every ten minutes without a key (432/day versus the published 500/day/IP allowance). A configured key still needs the correct feeder entitlement. Responses older than the existing 45-second freshness bound are omitted, not re-timestamped.
- The relay's cache combines concurrent misses, tolerates cache-store failures after a successful upstream reply, and respects the coordinator's remaining TTL. A forecast that is already cached remains available when a different query triggers Open-Meteo's cooldown.
- Pooled replies identify unavailable configured sources and set `partial`. `/health` includes the actual global collector's state under `flightPool`, separate from the edge instance's other diagnostics. FlyItaly response headers for plan/minute/month allowance and monthly usage are retained by whitelist; keys and other headers are excluded.
- The directory corrects Heidrun and Tern reference coordinates, adds Cumbernauld, clarifies Kirkwall's fuel-stop role and reference values, and adds sourced EGPA/EGPG runway bearings. Glasgow and Kirkwall join the nearby METAR list. Source details are in the factual review.

No existing source was replaced with a first-success fallback. The browser still adds a direct airplanes.live response when that connection has access. None of these changes establishes that every visitor can access that direct provider.

## Local validation

All **96 tests**, TypeScript, hook-order lint and the production build passed during implementation. Phone and desktop smoke checks passed. Wrangler 4.169.1 successfully bundled the Worker and recognised the SQLite Durable Object binding. The native local runtime's `/health` showed `coordinator: global` and `storageAvailable: true`; a collection returned adsb.fi plus airplanes.live and persisted its result. Initial native-fetch binding failure was corrected before the successful runtime check.

New tests cover 100 simultaneous consumers, complete readable pooled replies for every consumer, cache/cooldown/reuse after a completed-collection restart, cross-region request slots, quota-header sanitisation, fail-closed storage behaviour, asynchronous edge-cache misses, weather cache ordering, cache-store failure and anonymous adsb.lol cadence. These are mocked concurrency tests; production was not load-tested.

The [post-fix cache simulation](2026-11-30-cache-after.json) records one FlyItaly call for 100 cold consumers, zero for a warm batch, and a cached forecast returning 200 during another query's cooldown. The older evidence remains as the pre-fix reproduction. [Native runtime evidence](2026-11-30-local-worker-collection.json) contains the successful local collection; no real provider keys were installed in that local runtime.

## Hosting and deployment

`relay/wrangler.toml` adds the `FLIGHT_POOL` binding and `flight-pool-v1` SQLite migration. The relay deploy workflow and its secret-management commands use the validated Wrangler version with Node 24 (the package requires Node >=22.12). CI adds a secret-free Worker dry-run job. Existing secret names remain unchanged.

SQLite Durable Objects are supported on Cloudflare's Free plan. Its documented limits include 100,000 object requests/day, 13,000 GB-seconds/day and 100,000 rows written/day, with free operations failing at a limit. Edge-cache hits reduce collector requests, but geographically distributed misses and ordinary Worker requests still count. A five-second provider budget does not establish unlimited free hosting capacity for any visitor count. On a paid account, charges above included allowances are possible; no plan upgrade or billing change is part of this implementation. [Cloudflare pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [storage limits](https://developers.cloudflare.com/durable-objects/platform/limits/).

After deployment, check `flightPool.lastResult` and FlyItaly's actual entitlement headers; test a small number of visitors, observe source/region status and retain a post-deployment receipt. The object coordinates normal collection and completed-state restarts. It is not an account-wide quota reservation system for every application using the same provider key, and a process failure before state persistence is not proven to reserve an upstream request atomically.

## Still unresolved

- A collector cannot return a helicopter none of its accessible feeds supplies. The [HKS977 trace](2026-11-30-helicopter-trace.json) found OpenSky coverage, but live use requires prior written agreement. No OpenSky integration or contact was performed.
- The 45-second position cutoff remains. Airplanes.live's approximately 48-second-old HKS977 position is intentionally not called live.
- The current three query regions do not cover the whole Norwegian shelf; corrected Heidrun is outside them. Correcting the reference position does not extend aircraft reception/query coverage. Extra regions need a new provider budget and coverage check.
- Feeder entitlement activation and alternative-network account access remain unverified. No Pi configuration changed.
- Fresh atmospheric weather availability, discarded restriction overrides and the broader regulatory/registry findings remain in the audits. The weather cache-order repair does not remove every upstream 429 or validate forecast limits.

PR #27 remains separate and must not be described as merged by this repair.

## Subsequent implementation and release

The earlier three-region intervals and unresolved-restriction notes above describe this repair's initial implementation. The [crew-dashboard follow-up](2026-11-30-crew-dashboard.md#released-and-checked-live) adds a fourth central-Norway region, adaptive FlyItaly limits, 60/780-second adsb.lol intervals, separate retained reports and restriction persistence. It records the successful production release and confirmed FlyItaly feeder headers; the original evidence above is preserved.
