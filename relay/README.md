# ChopperCheck flight and weather relay

A Cloudflare Worker that fetches aircraft, airport weather, forecasts, marine observations and AIS for choppercheck.com.
The site uses this server-side relay for shared caching and provider access. It replaces the old relay at
`choppercheck-flight-api.ornatehinny4.chatgpt.site` with code that lives here.

Start with the [project README](../README.md), [architecture](../docs/ARCHITECTURE.md) and
[operations guide](../docs/OPERATIONS.md). The [30 November audit](../docs/audits/2026-11-30.md) records
current failures, observed recovery and tests. Configured providers are not necessarily healthy providers.

**Aircraft sources, pooled.** Every source that answers is used, not just the first: each visitor's browser asks
airplanes.live directly (it allows that and blocks Cloudflare), and this relay asks the rest at the same time:

- adsb.fi and airplanes.live (both returned HTTP 403 from the deployed relay during the 30 Nov 2026 audit; kept in case
  that changes, and skipped for a minute after each refusal)
- FlyItalyADSB (`FLYITALY_API_KEY`), five-second shared snapshots only when reported minute/monthly limits support all regions; otherwise 40 seconds per region with four regions
- adsb.lol (`ADSB_LOL_API_KEY`, optional feeder key), collected at most every 60 s per region with the key,
  or every 780 seconds without one, with four configured regions. The published feeder allowance is 7,200/day; verify the key's entitlement.

Each answer stays a separate feed with its own timestamp and credit; the site merges them by aircraft and keeps
the freshest position, so an aircraft heard by any one network is shown.

`/health` includes the global aircraft collector's state under `flightPool`, including last source outcomes,
region expiries and whitelisted FlyItaly quota headers. Other diagnostics remain local to the serving Worker.
Its `ok: true` means the Worker responded, not that all sources are working or all regions contain fresh data.

One named SQLite Durable Object (`FlightPool`) coordinates collection for all visitors and regions, combines
simultaneous misses and persists completed answers, cooldowns and source reuse state. The outer Worker still
uses five-second memory/edge caches, preserving the coordinator's remaining TTL. It does not fall back to
uncoordinated collection if the object is unavailable. See the [repair report](../docs/audits/2026-11-30-pooling-fix.md)
for local validation, deployment requirements and Cloudflare free-plan limits.
Public Bristow/OHS boards are globally cached for 120 seconds by operator/base/date; failures back off for 30 seconds. NHV Aberdeen is imported when its public board is available; CHC remains an official link.
Current weather/METAR is cached for 5 minutes; Open-Meteo forecast/marine/elevation pass-through for 10 minutes.
Rig AIS is cached for 30 minutes, buoys for 15 minutes and nearby vessels for 5 minutes.

Deployment requires the `FLIGHT_POOL` binding and `flight-pool-v1` SQLite migration in `wrangler.toml`.
The workflow uses Node 24 and Wrangler 4.169.1. Verify the existing Cloudflare plan before deployment;
no paid-plan upgrade is required for SQLite Durable Objects, but free quotas and paid usage allowances differ.
Cached forecasts are now served before checking upstream cooldown; fresh atmospheric weather may still fail
when Open-Meteo is rate-limiting requests.

The user's intended five-second shared aircraft updates fit the published FlyItalyADSB feeder allowance
when each region is collected once per cycle. Actual key activation, quota use and duplicate requests still
need verification. See the [budget calculation](../docs/OPERATIONS.md#aircraft-buffering-and-flyitalyadsb-budget).

## One-time setup (about 10 minutes)

1. Sign up free at <https://dash.cloudflare.com/sign-up>. Open **Workers & Pages** once and pick your
   `workers.dev` subdomain.
2. **My Profile → API Tokens → Create Token →** use the **Edit Cloudflare Workers** template.
3. In GitHub: **choppercheck → Settings → Secrets and variables → Actions → New repository secret**, add:
   - `CLOUDFLARE_API_TOKEN`: the token from step 2
   - `CLOUDFLARE_ACCOUNT_ID`: from the right-hand side of the Cloudflare Workers page
   - `FLYITALY_API_KEY`: your FlyItalyADSB key
   - `ADSB_LOL_API_KEY` (optional): an adsb.lol feeder key from <https://www.adsb.lol/mmb> → "receiver",
     opened from the network your feeder is on. Without it adsb.lol allows only 500 requests/day per IP,
     shared with everything else on Cloudflare, so it usually answers 429.
   - `BARENTSWATCH_CLIENT_ID` and `BARENTSWATCH_CLIENT_SECRET` (optional, free): register a free API client at
     <https://www.barentswatch.no/minside/> (Open AIS data, NLOD licence) so `/api/rigs` automatically updates
     mobile drilling rig (MODU) map pins from satellite + coastal AIS every 30 minutes.
   - `AISSTREAM_API_KEY` (optional, free): a free key from <https://aisstream.io/> used as a fallback for
     coastal/Southern North Sea mobile rigs not covered by BarentsWatch.
4. **Actions → Deploy flight relay to Cloudflare Workers → Run workflow.** The relay appears at
   `https://choppercheck-relay.<your-subdomain>.workers.dev`. Open `/health` there to check it.
5. To override the frontend's relay: **Settings → Secrets and variables → Actions → Variables → New repository
   variable** `FLIGHT_API_ORIGIN` = that URL, then re-run the Pages deploy. If unset, the app uses the checked-in
   production default in `src/services/apiOrigin.ts`. The Vite development proxy has a separate target.

Keys stay in Cloudflare and are never sent to the browser or stored in this repository.

## Signed supplemental snapshots

The existing shared FlightPool also accepts bounded signed batches from the home Pi at `POST /api/ingest/supplemental`. The Worker publishes only an Ed25519 public verifier; signing keys stay on the Pi. ADSBHub and adsb.fi remain separate feeds with original position times and source credits. The Pi uploads every ten seconds. OpenSky API collection/public display is disabled following its later licensing reply and the user's free-only requirement: legacy signed OpenSky entries are discarded without rejecting the other sources, and persisted OpenSky batches are purged on startup. `/health` → `flightPool.supplemental` reports upload/collection ages and `disabledSources`. The separate OpenSky receiver contribution is independent. See the [receiver guide](../scripts/pi/README.md#shared-website-collector) and historical [integration report](../docs/audits/2026-12-01-supplemental-buffer.md).

## Optional Radixwave offshore comparison

`RADIXWAVE_API_KEY` is an optional private Worker secret. The existing deployment
workflow can provision it from the same repository Actions secret, but no key
has been uploaded. Explicit credential-destination approval is still required;
see the [current implementation report](../docs/audits/2026-12-03-offshore-budget-board-matching.md).
No key, invalid dates, a future start or expiry disables collection. The explicit
UTC window currently ends at `2027-01-01T00:00:00Z` and cannot exceed 32 days.

Only `north-sea` and `norway-central` demand can spend this source's budget:

- North Sea / West of Shetland: south 56.8, north 62.5, west -5.5, east 6.5.
- Norwegian offshore waters: south 62, north 69, west 0.5, east 13.5.

Rectangles deliberately include nearby shore bases and coastal fringes; this is
not a precise sea mask. UK/Ireland and South UK views do not trigger Radixwave.
Requests include all aircraft within the selected rectangle, capped at 250.
Filtering helicopters after receiving a response does not reduce the unit cost.
A truncated response does not establish complete regional coverage.

One global Durable Object collection is shared by all visitors and both areas:
at least 75 seconds between requests from 05:00–19:00 UTC and ten minutes
otherwise. This is a cost-priority window, not a calculation of daylight or
flight permissions. When both areas are active, the oldest cached area is
queried first; each area's refresh can therefore be slower than the shared
cadence. No relevant visitors means no queries. Existing sources keep their
normal pooling and refresh.

A durable reservation precedes each data request. The UTC-month ceiling is
24,000 attempts including failed requests, leaving at least 1,000 reported units
unallocated. Remaining weighted time in the calendar month can slow the cadence
further. A full 31-day baseline requires at most 22,692 attempted requests; tests
also cover 28- and 29-day months and a reduced allowance. Budgets survive restarts.
`/v1/usage` must verify Free, no billed overage and adequate limits initially
and every fifteen minutes. Usage and aircraft requests share at least 1.1 seconds
of spacing to respect the Free plan request-rate limit. Exhaustion, missing/invalid Free confirmation and
storage failure stop this optional collection. No billing/upgrade API is called.

Original observation ages are preserved. Reports over 45 seconds old can be
re-enveloped with correctly increased `seen_pos` for the separate ten-minute
last-seen/ground context; their observed time is not renewed. `/health` exposes
`flightPool.radixwaveTrial` dates, areas, cadence, next request, counter and
snapshot metadata without credentials. `freshAdditionalHelicoptersInRelay`
compares current relay inputs only, includes fresh ground reports, and omits
browser-direct Airplanes.live. It is not a whole-site missing-helicopter count.

To stop, remove the Worker secret or shorten the end date and deploy. Removing
only the GitHub secret does not revoke an already provisioned Worker secret.
Edge answers may persist for five seconds; browser reports retain ordinary ages.
Do not extend into standing use without resolving own-network/partner provenance
and public-buffer terms.


### Pi transport

The provider's allowance endpoint returned HTTP 403 to the Worker but HTTP 200
from the home network. `RADIXWAVE_TRANSPORT=pi` delegates only the network
requests through the existing signed collector. The same global Durable Object
still verifies Free/no overage and reserves the single monthly budget. Public
flight reads return immediately with cached data and register relevant demand.
Demand is stored at most every thirty seconds per area, alongside the quota and
leases, and expires after two minutes. An object restart therefore cannot lose
the next job while its demand is still recent. Health lists active areas.

An authenticated supplemental upload can receive `radixwaveJob` and return
`radixwaveResult` in its next signed envelope. The object persists the lease and
any data-unit reservation before delivery, never redelivers a lease, validates
its ID/expiry, and acknowledges results separately from normal supplemental
feeds. The lease expires after 45 seconds; failed/lost attempts remain charged
conservatively. Raw result envelopes are not retained as supplemental data.

The Pi reads the key from `~/.config/choppercheck-feeders/radixwave-api-key`
with mode 0600. Its local `radixwave-bridge.json` tracks executed lease IDs,
last request time and the pending result; it contains no key. Only the usage
endpoint and the two exact capped rectangles can be requested. All API calls
are spaced by at least 1.1 seconds. The bridge thread does not block other feed
collection or uploads. API fetch/publication has the additional ten-second
upload scheduling latency; the central 75/600-second cadence governs job
reservations. Health identifies `transport: pi` and pending job kind/expiry.

Stage and run the collector tests first, preserve the installed script as a
backup, install the key privately, then restart only the existing user collector
service. Keep receiver/MLAT services untouched. Verify signed uploads, Free
confirmation, actual original position ages and a full-pool comparison after
deployment. Removing the Worker key, expiring the window or removing the Pi's
key stops this optional input; do not stop the whole collector to disable it.
