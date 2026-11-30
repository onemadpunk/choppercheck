# Crew dashboard, schedules and retained reports

Implementation following the user's request to continue the Choppers App comparison. This extends the existing ChopperCheck preview; no competitor code or private endpoints are reused. Release is tracked in [PR #28](https://github.com/onemadpunk/choppercheck/pull/28). The baseline audits remain historical evidence.

## Delivered behaviour

- **Crew view** entry in the existing header, or `?new=1`, opens Today/Flights/Map/Rigs navigation. An explicit link overrides a saved Pro preference. The old view and Pro remain available; this is not a forced default switch for all visitors.
- Today presents the selected rig, weather loading/unavailable/retry states, feed availability and retrieval times, nearby helicopter reports, departures/returns and the existing seven-day detail. Desktop uses two columns; phone uses one. Card export uses the selected aircraft preset and weather model.
- Flights separates searchable aircraft reports from the operator board. Search covers callsign, registration, type and operator. Proximity does not confirm a destination or an inbound flight.
- Public **Bristow** and **OHS** boards import supported shore bases/dates through the relay. Scheduled/actual departure and estimated/actual arrival remain separate; missing values stay missing. OHS actual markers are parsed without inventing the earlier scheduled time. The board includes official source links and retrieval time, and preserves the provider's update label without guessing its timezone. Employer check-in time remains the instruction to follow. CHC and NHV remain official links; their adapters are not verified.
- Live aircraft still expire after **45 seconds**, with at most ten seconds of position prediction. Helicopter reports can remain separately for **ten minutes**, at their original coordinates and timestamp. The grey last-seen map layer is off by default. Retained reports are excluded from live alerts, target selection, turnbacks and ETAs; the UI says the current position/status is unknown.
- A fourth shared query circle, **central Norway (65.4, 7.5; 250 NM)**, includes the Heidrun/Norne geography. Query geometry does not create receiver coverage or provide full Norwegian/Barents coverage.
- The global SQLite collector coalesces concurrent requests, persists completed state/cooldowns and caches operator boards for 120 seconds (30-second failed-board backoff). Failures do not start uncoordinated aircraft collection.
- FlyItaly defaults to 40 seconds per region across four regions until reported minute/monthly limit headers support five-second collection. Five-second all-region collection would be 48/minute and 2,142,720 per 31-day month. Conservative pacing is 8,640/day and 267,840 per 31-day month. These are scheduled-request calculations, excluding other applications using the key. adsb.lol uses 60 seconds/region with a configured feeder key or 780 seconds anonymously.
- Individual ceiling, pitch/roll, inclination and heave restriction edits now persist independently. Crew landing/flights/rigs screens skip map-grid/corridor forecast work; compact-map grid work is also skipped with its overlay off. Cached weather is checked before upstream cooldown. This reduces requests but does not establish a global weather quota budget.
- Source-backed Heidrun/Tern coordinates and Cumbernauld/Kirkwall details are part of the same release, as documented in the factual ledger. Metadata/data notice now describe the current app and feed contract.

## Sources and hosting checks

The adapters were derived from the operators' public boards and their own published lookup requests: [Bristow flight status](https://www.bristowgroup.com/flight-status) and [OHS flight times](https://ultimate-aviation.net/flight-times/). A local native Worker returned actual Bristow Aberdeen and OHS Sumburgh rows, including distinct scheduled/actual fields. These were bounded read-only canaries, not load tests. Public endpoints can change or refuse relay access; failures remain visible and link to the official board.

The existing authenticated Cloudflare dashboard was inspected read-only and showed **Workers Free / Current plan**, on 30 November 2026. No upgrade or billing change was made. SQLite Durable Objects are supported on Free, but Worker requests, object requests, duration and storage each have quotas. The deployed FlyItaly key's actual allowance still needs a successful response's whitelisted headers; feeding a network alone does not prove API activation.

## Validation and release

- All **111** unit/regression tests passed; TypeScript and hook-order lint passed.
- Production build passed without a localhost API-origin override. Vite emitted its existing config-loader/chunk-size advisories.
- Wrangler **4.169.1** dry-run passed with the `FLIGHT_POOL` Durable Object binding.
- Synthetic crew smoke passed on **390×844** and **1366×900**, five assertions groups per viewport: crew navigation and no unnecessary grid calls; fresh versus retained/search behaviour; schedule row/status/time layout; full-width map/optional last-seen layer; individual restriction persistence. Fixtures intercept API calls; this does not validate live reception, meteorology or operator decisions.
- The existing crash smoke also passed for phone and desktop, opening a rig, weather and the preview without uncaught errors. Earlier local browser checks loaded actual OHS rows and checked the Today/map flow. Production deployment/canaries are recorded in the PR release follow-up after completion. Do not infer a live deployment from this pre-release report.

## Remaining work

The [factual ledger](2026-11-30-factual-review.md) remains open for operational limits, deck-motion assumptions, aircraft equipment, directory metadata, AIS freshness and weather-model labels. The site is not guaranteed to show every FR24 target. CF/provider refusals, sparse reception and stale observations can still cause gaps. OpenSky permission is not granted and its request remains unsent. No new receiver was installed. PR #27 remains separate and unmerged. This release does not turn an estimated weather result into an operator clearance or choose a rescue transfer as a routine route home.

## Released and checked live

[PR #28](https://github.com/onemadpunk/choppercheck/pull/28) merged at `d1a4d7d9a5fd944ad836465b932eba786634914c`. Both the [Worker deployment](https://github.com/onemadpunk/choppercheck/actions/runs/46515193196) and [Pages deployment](https://github.com/onemadpunk/choppercheck/actions/runs/46515193128) succeeded. Pages required one rerun after an immediate artifact-metadata lookup failed; the uploaded artifact existed and the retry needed no code change. [The production receipt](2026-11-30-crew-release.json) preserves bounded checks and original source timestamps.

The published page served `index-C1RWL204.js`, matching the local production build, with Crew view/central Norway code and no localhost API-origin override. Production `/health` reported a global collector and available storage. Actual FlyItaly headers confirmed **feeder, 300/minute, 10,000,000/month** (6,203 used at the recorded sample), so the five-second shared collection budget fits its reported allowance, before other key usage. North Sea and central Norway returned fresh FlyItaly snapshots. Other relay sources remained unavailable at this sample: adsb.fi and airplanes.live 403, adsb.lol 429. The actual browser also added airplanes.live directly; this path is per visitor, not the shared FlyItaly buffer.

Live Bristow Aberdeen returned 12 rows and OHS Sumburgh five. Desktop/phone browser navigation, the actual OHS board and compact map were checked. An existing browser initially showed its older shell during update; reload then loaded the released bundle. The phone map had no horizontal overflow and the temporary viewport was reset. [Open Crew view](https://choppercheck.com/?new=1&rig=wos-glen-lyon-fpso). This remains an opt-in view; the broader factual ledger and missing-reception issues remain open.
