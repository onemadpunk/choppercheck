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
- FlyItalyADSB (`FLYITALY_API_KEY`), every request
- adsb.lol (`ADSB_LOL_API_KEY`, optional), reused for 40 s per region in each Worker instance. The published
  feeder allowance is 7,200/day; this local reuse does not enforce a global per-key cap.

Each answer stays a separate feed with its own timestamp and credit; the site merges them by aircraft and keeps
the freshest position, so an aircraft heard by any one network is shown.

`/health` shows each source's last result in the serving Worker instance. Its `ok: true` means the Worker
responded, not that all sources are working or all regions contain fresh data.

Each successful regional answer is cached for 5 seconds. Completed cache entries are reused, but concurrent
cold misses are not currently combined and Worker-local state is not a global collection/quota coordinator.
Current weather/METAR is cached for 5 minutes; Open-Meteo forecast/marine/elevation pass-through for 10 minutes.
Rig AIS is cached for 30 minutes, buoys for 15 minutes and nearby vessels for 5 minutes.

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
