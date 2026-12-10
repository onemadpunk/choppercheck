# Operations and verification

`npm run smoke:navigation` checks the shared site frame and flights-only map
in ten isolated presentation/viewport combinations. It is required in CI and
Pages alongside the existing smokes. Progressive traffic tests use delayed
mock sources; no provider load tests are needed. See the
[10 December report](audits/2026-12-10-navigation-flight-map.md).
Its [release receipt](audits/2026-12-10-navigation-flight-map-release.json)
records PR #59, successful CI/Pages and the bounded public checks. The local
and deployed bundle filenames differed; deployment identity was established
from the successful Pages run's merge SHA and observed release controls,
rather than assuming filename equality.

The [phone map follow-up](audits/2026-12-06-phone-map-followup.md) strengthens
`smoke:weather-access` with a saved Arran / Glen Lyon setup and tab reopening.
Phone acceptance checks the map's actual starting position as well as control
sizes and direct actions. A loaded new bundle alone does not establish usability.

The 6 December [weather/phone repair](audits/2026-12-06-weather-math-phone-map.md)
adds formula regressions and phone geometry checks to the existing
`smoke:weather-access` command. The test uses disposable contexts and mocked
provider responses; it does not change user preferences or consume API quota.
Daily extrema may be null when no real reading exists; keep missing-data
labels in consumers and exports. The FPSO estimate is still a generic heuristic.

## Local setup

The app uses React, TypeScript, Vite and Leaflet. The backend is a separate Cloudflare Worker. CI currently uses Node 20; the audit machine used Node 26.13.0 and npm 11.20.0. Check the installed Vite version's Node engine requirement when choosing a local runtime.

```sh
npm install
npm run dev
```

The default dev server is port 3000. The `/live-api` proxy in `vite.config.ts` targets the production relay. Open-Meteo requests in development use the direct path; production uses the relay-first path. Local and production data availability can therefore differ.

The audit installed dependencies using `npm install --package-lock=false --no-audit --no-fund` to avoid changing the repository's dependency manifests. The audited build resolved Vite 8.4.0. There is no tracked npm lockfile. The existing `bun.lock` has an older package name and dependencies absent from `package.json`; CI does not use it. Consolidate package-manager/lockfile policy as a separate maintenance change.

`npm run clean` contains the Unix command `rm -rf dist`; it is not a portable Windows cleanup command. No cleanup is required for the checks below.

## Existing checks

```sh
npm run check
npm run lint
npm test
npm run build
npx playwright install chromium
npm run smoke:crew
npm run smoke
```

On a Windows machine with Chrome already installed, the existing smoke script can use it:

```powershell
$env:CHROMIUM_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
npm run smoke
```

- `check` includes app, test and Worker TypeScript through the project configuration.
- `lint` enables only the React hook-order rule, not a general code-quality/security lint suite.
- `test` runs the tests under `tests/`. They mock network behaviour and verify parsing, gap handling, pooling, identity, limits calculations, turnbacks and visible polling.
- `smoke` loads a local production build on phone and desktop sizes, opens a shared rig/weather and preview screen, and checks crashes/blank output. Some optional clicks are allowed to fail; no assertion requires a fresh forecast or fresh aircraft.
- `scripts/live-radar.test.ts` is an older mocked test file, despite its name. It is excluded from `npm test`; its missing timestamps/position ages and sequential-fallback assumptions cause three failures against the current pooled contract.

Do not infer successful live-data delivery from these checks alone.

## Repeat the audit

The following tools were added for the handover. They do not require provider credentials, install feeders, change server data or send messages. The browser checks use disposable browser profiles. Choose fresh output names to preserve a dated baseline.

```sh
# Production HTTP checks. --direct adds one public North Sea query to three networks.
node scripts/audit-live.mjs --direct --output docs/audits/YYYY-MM-DD-live.json

# Deployed phone, desktop and preview navigation, screenshots and network summaries.
node scripts/audit-browser.mjs

# Isolated restriction edits, export availability and offline shell reload.
node scripts/audit-interactions.mjs

# Simulate concurrent cache misses locally; no external requests are made.
npx tsx scripts/audit-cache.ts

# Bounded paired relay/direct helicopter comparison; always choose a new output name.
npx tsx scripts/audit-helicopter-coverage.ts --output docs/audits/YYYY-MM-DD-coverage.json --samples 3 --interval 30
```

Browser scripts write to `docs/audits/<UTC-date>-browser/` and `...-interactions/`. They use `CHROMIUM_PATH` if supplied, otherwise Playwright's installed Chromium. A fresh same-day run replaces those same-day files; archive them first when retaining multiple runs.

`audit-live` exits nonzero on HTTP/transport failures. HTTP 200 with empty or partial data still requires inspection. `audit-browser` checks rendering/navigation and records forecast/network failures; a zero exit does not certify forecast availability. `audit-interactions` also exits nonzero for failed behaviour checks; it deliberately reproduces the unfixed restriction bug at this baseline. A `passed: null` check is unverified/blocked, not passed.

Do not simulate a 100-person burst against production or a provider. Use the mocked cache script.

## Environments and deployments

| Component | Configuration | Trigger |
| --- | --- | --- |
| Pages frontend | `.github/workflows/deploy-pages.yml` | Push to main/master, or manual dispatch |
| Relay Worker | `.github/workflows/deploy-relay.yml`, `relay/wrangler.toml` | Push to main affecting relay/workflow files, or manual dispatch |
| PR checks | `.github/workflows/checks.yml` | Pull requests, or manual dispatch |

Pages builds, checks, smoke-tests and publishes `dist/`, including `CNAME` and a `404.html` fallback. A successful deployment does not prove upstream APIs are available. The Worker is deployed separately, so frontend and relay commits can differ legitimately when a change only affects one side.

Production defaults to `https://choppercheck-relay.one-mad-punk.workers.dev`. Repository variable `FLIGHT_API_ORIGIN` becomes the frontend's `VITE_FLIGHT_API_ORIGIN` at build time. Changing it needs a Pages rebuild. The local Vite proxy has its own target; changing the repository variable does not rewrite that proxy.

## Server-side credentials

| Name | Used by |
| --- | --- |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | GitHub relay deployment |
| `FLYITALY_API_KEY` | FlyItalyADSB aircraft requests |
| `ADSB_LOL_API_KEY` | Optional adsb.lol authenticated allowance |
| `BARENTSWATCH_CLIENT_ID`, `BARENTSWATCH_CLIENT_SECRET` | Optional AIS token and positions |
| `AISSTREAM_API_KEY` | Optional AIS WebSocket fallback |

The relay workflow skips deployment if no Cloudflare token exists. Optional-secret steps can succeed after skipping an absent secret; a green step alone does not verify entitlement. Never put these keys in a Vite environment variable or commit their values.

## Aircraft buffering and FlyItalyADSB budget

The frontend's refresh and the provider's request budget are separate:

```text
Visitors -> ChopperCheck relay -> cached regional snapshot
                             -> provider only when a refresh is required
```

The later [pooling repair](audits/2026-11-30-pooling-fix.md) routes aircraft collection through one named SQLite Durable Object and combines concurrent misses both there and at the edge. It preserves completed answers and source cooldown/reuse state. A warm edge cache needs no collector request; a warm collector needs no provider call. These are different savings. Inspect deployed `/health` → `flightPool` before assuming the new collector is active.

FlyItalyADSB's [feeder documentation](https://flyitalyadsb.com/community/feeder/) and [limits](https://flyitalyadsb.com/data/api/docs/limits-and-errors/), checked 30 November 2026, state **300 requests/minute and 10,000,000/month** for an activated feeder benefit, for non-commercial use. Ordinary Free allowance is 30/minute and 300,000/month. Limits are per key across all devices/servers.

With one effective shared refresh per region every five seconds, continuously:

| Scope | Requests/minute | 30-day month | 31-day month |
| --- | ---: | ---: | ---: |
| One region | 12 | 518,400 | 535,680 |
| All four regions | 48 | 2,073,600 | 2,142,720 |

That fits the published feeder allowance, before other use, retries and duplicate collection. It does not fit ordinary Free allowance. It is a sizing calculation, not measured current account usage. The collector permits this cadence only after upstream minute and monthly limit headers cover all configured regions. Without those headers, or with ordinary Free limits, it uses 40 seconds per region: at most 8,640 scheduled calls/day and 267,840 per 31-day month, excluding other applications using the key.

Activate/check the feeder benefit through My API from the receiver's network. To verify the actual deployed key, inspect only the upstream `X-FIA-Plan`, `X-FIA-Limit-Per-Min`, `X-FIA-Quota-Month` and `X-FIA-Used-Month` headers. The baseline relay discarded these headers. The repair retains them in global collector health by whitelist; no keys are exposed. The actual deployed entitlement still requires a successful live response with those headers.

The repair's tests cover one in-progress refresh per region, cross-instance coordination through the single object, retained source timestamps, completed-state restarts and quota-header sanitisation. It is not a reservation system for unrelated applications using the same key. With a configured adsb.lol feeder key, four regions collected every 60 seconds mean at most 5,760 scheduled calls/day. Without a key the 780-second interval means approximately 443.1/day. Confirm a configured key is actually a feeder key rather than a lower-allowance account key.

SQLite Durable Objects are available on the Cloudflare Free plan. Its object requests, duration, rows written and ordinary Worker requests have separate quotas; edge-cache hits matter to these budgets. The existing account was verified read-only in its Cloudflare dashboard as Workers Free on 30 November 2026; no billing change was made. Monitor actual use before promising a visitor count fits free hosting. See the repair report's deployment section. Do not upgrade billing as part of routine deployment.

## Weather buffering

Forecast/marine/elevation pass-through requests are cached for ten minutes, keyed by the full request path/query. Current weather/METAR replies are cached for five minutes. Different locations, fields, model lists and query precision create different keys. A map grid and corridor request are not the same cache entry as a selected rig's forecast.

Open-Meteo can charge weighted usage for many models, locations and variables. A ten-minute TTL does not mean one cheap request covers every rig and map. The repair combines same-instance concurrent cache misses, but weather still has no global usage budget or persistent last-good relay forecast.

The [Ireland background extension](audits/2026-12-04-ireland-weather.md)
keeps the fixed request at 48 locations with unchanged fields, models and
seven-day duration, redistributing its southern rows westwards. It does not
increase those per-refresh weighted-cost inputs. Do not treat this as a new
global quota guarantee, or add denser/regional grids without a shared budget.

When the forecast host reports 429, the relay records a local cooldown and returns 503. The browser tries the direct API; its own 429 triggers a one-minute direct cooldown. A whole rig can share an internet address, so independent direct fallbacks may share upstream rate limits. If no saved forecast exists, the app correctly reports that it has no estimate.

The baseline had a reproduced cache-order bug: provider cooldown was checked before the cache, hiding another query's valid cached forecast. The repair checks cache first. `scripts/audit-cache.ts` now demonstrates the cached forecast returning 200 during cooldown with the same two mocked upstream calls; the pre-fix evidence is preserved in the baseline audit.

There are two browser fallback stores: raw responses up to twelve hours old and processed per-rig forecasts up to 48 hours old, with elapsed hours removed and age indicated. A cold browser has neither. The audit observed marine and METAR data despite missing atmospheric forecasts; inspect these separately.

## Aircraft identity directory

`npm run build` requires Python 3 as well as Node. Its standard-library
builder prepares `public/aircraft-directory/` from the attributed Mictronics
ODC-By export, pinned to the fetched upstream commit. These generated files
are ignored by Git and deployed with Pages; they are not included in PWA
precache. Do not deploy a build without the manifest, versioned shards and
licence. `npm run update:aircraft-directory` forces a refresh; a complete local
snapshot under seven days old is otherwise reused. The Pages workflow has a
weekly Monday 05:23 UTC schedule. Source failures fail publication rather than
replacing the live directory with an empty dataset.

Checked exceptions are in `src/data/aircraftCorrections.ts`, with evidence,
dates and expiry. Do not infer registrations from callsigns or nearby hexes,
copy photo URLs into these records without permission, or treat a registered
owner as a confirmed operator. No live position or mission fields belong in
this dataset. The current G-XSAS record expires 4 June 2027 and then falls back
to other available references. See the
[implementation report](audits/2026-12-04-aircraft-directory.md) for client
caches, photo API limitations and release evidence.

## Receiver operations

The FR24 comparison account is supported by the independent user unit
`choppercheck-fr24-feed.service`; see its
[setup/operations record](audits/2026-12-02-fr24-contributor-setup.md).
It consumes local readsb data only, with FR24 MLAT off. The vendor binary is
pinned/extracted without system installation, so apt does not update it.
Its web management port is reachable from the home LAN; the documented bind
setting did not provide localhost isolation in the installed version. Do not
copy private sharing keys, configuration, station IDs or antenna details into Git.

OpenSky API collection/public integration is removed following its later
licensing reply and the user's free-only requirement. The separate
`opensky-feeder.service` is only an outward receiver contribution. Do not restore
API use on the basis of feeder credits or the earlier automatic acknowledgement.
The relay discards legacy OpenSky batches and reports it in `disabledSources`;
other sources must remain usable. See the
[removal report](audits/2026-12-02-opensky-removal.md) for installation/release status.

The supplied Pi transcript reports active clients for adsb.fi, adsb.lol, airplanes.live, TheAirTraffic and FlyItalyADSB on 27 November. It does not verify that a website key has feeder benefits activated. A receiver can contribute to several networks while its local tar1090 view still shows only the aircraft it receives or configured return feeds.

With an authenticated Pi shell, read-only checks can include:

```sh
systemctl --no-pager --plain list-units --type=service --all readsb.service adsbfi-feed.service adsbfi-mlat.service adsblol-feed.service adsblol-mlat.service airplanes-feed.service airplanes-mlat.service theairtraffic-feed.service theairtraffic-mlat.service flyitalyadsb-feed.service flyitalyadsb-mlat.service
journalctl --no-pager -n 30 -u flyitalyadsb-feed -u flyitalyadsb-mlat
```

No SSH login was authenticated during the audit, so current feeder/service status is still unverified. Record sanitized service results, not passwords, private addresses, receiver UUIDs, antenna coordinates or raw configuration files.

## Triage

1. Establish the current deployed commit from GitHub Actions and compare live asset references with the build when needed.
2. Read `/health` timestamps and individual source results. `ok: true` means the Worker responds, not that all providers work; results are local to the serving instance and are not per-region fleet telemetry.
3. Query one `/api/flights?regions=...` at a time. Inspect every `feeds[]` entry, its timestamp and `seen_pos`, then the browser's direct-source result.
4. For a missing aircraft, record UTC time, registration/hex, approximate region, raw feed presence/age, browser filters and final displayed state. Compare the same period.
5. For weather, inspect `/api/om/forecast`, `/api/om/marine`, the direct fallback and `/api/weather` fields independently. HTTP 200 envelopes can contain null weather or empty observations.
6. For rigs/vessels, distinguish unconfigured credentials, provider failure, a short scan with no reports and a successful fresh fix. Current APIs do not expose all of these distinctions.
7. Check saved preferences, `?new=1` and service-worker freshness before attributing a user-specific difference to source coverage.

## Crew dashboard verification

`npm run smoke:crew` intercepts API requests with synthetic fixtures and rejects non-local targets. It checks phone and desktop navigation, schedule fields, fresh versus retained targets, map layout and individual restriction persistence. It makes no production/provider load test. Set `CHROMIUM_PATH` as above when needed. Vite allows one preview command per project: stop an existing preview first, or set `CREW_SMOKE_BASE=http://127.0.0.1:4175` to reuse it. Run the normal smoke after the crew smoke exits. Build without a local `VITE_FLIGHT_API_ORIGIN` override before preparing production assets.

For a bounded live release check, inspect `/health` → `flightPool`, one region reply and its original feed timestamps, and one supported operator/base/date board. A schedule retrieval time is not an ADS-B observation time or the provider's update time. Do not treat last-seen markers as current aircraft positions. Keep actual quota headers in release evidence, excluding credentials.

`npm run smoke:journey` checks saved published/manual legs, reload/order/edit/
remove, cancellation, exact report selection, ground state and Crew/Pro parity
at 390/320/1366 pixels using isolated synthetic fixtures. Run it after a build
and before the normal smoke; it owns preview port 4181. Both CI and Pages run it.
My journey uses the same existing free schedule cache, at 120-second visible
refreshes grouped per source/base/date. It changes neither aircraft quotas nor
the relay/Pi. Plans live only in `choppercheck_journey_v1`; clearing that key
removes a plan without clearing favourites or interface preferences. No source
time or original aircraft timestamp is renewed by a saved journey. See the
[journey report](audits/2026-12-05-journey-view.md).

`npm run smoke:panels` uses isolated synthetic aircraft and intercepts every
non-local request. It checks Pro header Tools, viewport bounds/layering,
keyboard/dismissal, existing selectors/actions and flight filtering/pinning at
320/390/768/1366/1920 pixels. It owns preview port 4182 and runs in both CI and
Pages after the journey smoke. Run preview smokes sequentially. See the
[flight-panel report](audits/2026-12-05-flight-panels.md); no relay deployment or
provider configuration is needed for this interface change.

`npm run smoke:weather-access` owns preview port 4183 and intercepts all
non-local traffic. It checks Crew/Pro weather access and the initially visible
week at 320/390/1366 pixels, legacy Simple and forecast-unavailable states,
direct location selection and deliberate reopen/scroll behaviour. Both CI and
Pages run it. Its multi-model fixtures include suffixed fields; source-model
absence must not be mistaken for a populated forecast. See the
[direct-weather correction](audits/2026-12-05-direct-weather.md).

### Recorded live entitlement

The Pi's additional adsb.fi snapshot path uses the contributing home network,
with one persisted request reservation per 30 seconds for all regions/visitors.
Check `collector-status.json` → `adsbfiBudget` and the relay's supplemental
source health. Do not make ad-hoc snapshot probes while the collector is running:
they share the feeder IP's allowance. Use the uploaded regional data instead.
See [Pi operations](../scripts/pi/README.md) and the
[integration report](audits/2026-12-01-adsbfi-snapshot.md) for release status.

The [30 November crew-release receipt](audits/2026-11-30-crew-release.json) confirms the deployed key returned FlyItaly plan `feeder`, minute limit `300` and monthly quota `10000000`. These are actual response headers, not an inference from Pi feeder status. They establish the recorded allowance; usage and future provider changes still need monitoring. The same receipt records a healthy global collector and successful schedule/region canaries. Pages' first artifact-metadata lookup failed immediately after upload; rerunning the failed job succeeded without code changes.


## Radixwave Pi transport and deployment adoption

`RADIXWAVE_UNUSED_QUOTA_BURST=true` allows ten-second global daytime leases
only while unused allocation released by elapsed month time is available.
Inspect `radixwaveTrial.unusedQuotaBurst`, `reservedUnits`, `unitCeiling`,
`nextRequestAt`, active areas and original snapshot times. Low surplus returns
to the normal quota-aware 75-second daytime minimum. With
`RADIXWAVE_NIGHT_SCOUT=true`, unused released allocation also funds a
60-second global night scout and validated additional-helicopter comparisons
can enable ten-second global follow-up. Low surplus restores the weighted
600-second-or-longer night cadence. See `radixwaveTrial.nightScout` for the
current target/mode and validated additional-report count. The target is not
a freshness guarantee: divide service across active areas and allow Pi/provider
latency. With two areas, normal scouting is about two minutes per area.
The independent hard cap, provider Free check, reserve and trial expiry still
apply. Disable the flag to restore normal pacing. Existing Pi code needs no
update. See the [refresh-gap diagnosis](audits/2026-12-04-refresh-gaps.md).

Disable `RADIXWAVE_NIGHT_SCOUT` to restore the previous night policy; the day
burst flag is independent. `/api/coverage-hint` is a bounded, uncached browser
control request containing region and Radixwave hexes only. It receives no
raw direct-provider feed. Hints expire after 45 seconds, cannot create demand,
must match current airborne Radixwave records and cannot shorten error/lease
cooldowns. Every provider job still reserves one shared durable unit first.
Do not repeatedly probe production to simulate viewers; use mocked tests.

See the [4 December rollout](audits/2026-12-04-radixwave-pi-transport.md).
The source is enabled through one-time jobs in the existing signed Pi upload;
the Worker still owns the global quota and cache. Inspect `radixwaveTrial`
transport, Free verification time, reservations, active areas and original
snapshot times. The Pi bridge state/status files contain no provider key;
its separately authorised configuration key must remain mode 0600.

Cloudflare's default object code-update strategy can leave an active object
running its previous version for up to five minutes after deployment succeeds.
Verify a feature-specific health field after that window before treating the
new object code as active. This is separate from the normal five-second edge
cache and provider snapshot age. See [Cloudflare's code-update documentation](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/).
Do not force an immediate reset merely to shorten routine verification.
