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
Public Bristow/OHS boards are globally cached for 120 seconds by operator/base/date; failures back off for 30 seconds. CHC/NHV are links only.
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
2. **My Profile â†’ API Tokens â†’ Create Token â†’** use the **Edit Cloudflare Workers** template.
3. In GitHub: **choppercheck â†’ Settings â†’ Secrets and variables â†’ Actions â†’ New repository secret**, add:
   - `CLOUDFLARE_API_TOKEN`: the token from step 2
   - `CLOUDFLARE_ACCOUNT_ID`: from the right-hand side of the Cloudflare Workers page
   - `FLYITALY_API_KEY`: your FlyItalyADSB key
   - `ADSB_LOL_API_KEY` (optional): an adsb.lol feeder key from <https://www.adsb.lol/mmb> â†’ "receiver",
     opened from the network your feeder is on. Without it adsb.lol allows only 500 requests/day per IP,
     shared with everything else on Cloudflare, so it usually answers 429.
   - `BARENTSWATCH_CLIENT_ID` and `BARENTSWATCH_CLIENT_SECRET` (optional, free): register a free API client at
     <https://www.barentswatch.no/minside/> (Open AIS data, NLOD licence) so `/api/rigs` automatically updates
     mobile drilling rig (MODU) map pins from satellite + coastal AIS every 30 minutes.
   - `AISSTREAM_API_KEY` (optional, free): a free key from <https://aisstream.io/> used as a fallback for
     coastal/Southern North Sea mobile rigs not covered by BarentsWatch.
4. **Actions â†’ Deploy flight relay to Cloudflare Workers â†’ Run workflow.** The relay appears at
   `https://choppercheck-relay.<your-subdomain>.workers.dev`. Open `/health` there to check it.
5. To override the frontend's relay: **Settings â†’ Secrets and variables â†’ Actions â†’ Variables â†’ New repository
   variable** `FLIGHT_API_ORIGIN` = that URL, then re-run the Pages deploy. If unset, the app uses the checked-in
   production default in `src/services/apiOrigin.ts`. The Vite development proxy has a separate target.

Keys stay in Cloudflare and are never sent to the browser or stored in this repository.

## Signed supplemental snapshots

The existing shared FlightPool also accepts bounded signed batches from the home Pi at `POST /api/ingest/supplemental`. The Worker publishes only an Ed25519 public verifier; signing keys stay on the Pi. ADSBHub and adsb.fi remain separate feeds with original position times and source credits. The Pi uploads every ten seconds. OpenSky API collection/public display is disabled following its later licensing reply and the user's free-only requirement: legacy signed OpenSky entries are discarded without rejecting the other sources, and persisted OpenSky batches are purged on startup. `/health` â†’ `flightPool.supplemental` reports upload/collection ages and `disabledSources`. The separate OpenSky receiver contribution is independent. See the [receiver guide](../scripts/pi/README.md#shared-website-collector) and historical [integration report](../docs/audits/2026-12-01-supplemental-buffer.md).
# Temporary Radixwave coverage comparison

The user requested a live pooled-feed trial while the source-provenance enquiry
is pending. `RADIXWAVE_API_KEY` is a server-side secret; the deployment workflow
copies the optional GitHub Actions secret to the Worker without printing it.
The two explicit UTC dates in `wrangler.toml` bound the trial to at most 24 hours.
Missing key, invalid dates, a future start or expiry prevent collection.

One shared request, at most every 30 seconds, covers `57,62,-5,8` with
`limit=250`. It is reused across all intersecting regional circles and visitors;
this is the tested North Sea/Shetland/southern Norwegian area, not a new
whole-UK or whole-Norway coverage guarantee. Original timestamps/ages remain
intact, so the existing 45-second live limit and ten-minute last-seen display
continue to apply. Existing sources remain pooled.

The global Durable Object reserves a unit durably before each data request.
A UTC-month counter stops after at most 3,000 attempts (including failures),
survives restarts, and leaves 100 units of the reported allowance unused.
`/v1/usage` must confirm the Free plan, no overage billing and the required
limits, initially and every 15 minutes. No upgrade or payment API is called.
Free quota exhaustion, provider failures and storage errors fail closed for
this optional source. At 250 aircraft per response each successful nonempty
data request costs at most one published unit. A fully active 24 hours at
30-second spacing is at most 2,880 requests, shared by all visitors.

`/health` exposes `flightPool.radixwaveTrial` configuration, reserved-unit
ceiling, result and snapshot time without credentials. Regional answers expose
`coverageTrial.freshAdditionalHelicoptersInRelay`; this compares current relay
inputs only. Browser-direct Airplanes.live can contain some of those same
aircraft, and the count includes fresh ground context. It is not a confirmed
rig inbound count or a whole-site missing-aircraft census.

To stop, remove the Worker secret or shorten the end date and deploy. Removing
only the GitHub secret does not revoke an already provisioned Worker secret. Edge
answers can persist for the normal five-second cache; browser-retained reports
age out under the normal rules. Expired trials do not publish the saved trial
snapshot on new coordinator responses. Do not extend this into standing use
without resolving own-network/partner provenance and the public-buffer terms.
