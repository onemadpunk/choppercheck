# ChopperCheck flight relay

A free Cloudflare Worker that fetches live aircraft and airport weather for choppercheck.com. Those providers
don't allow requests straight from a browser, so the site asks this relay instead. It replaces the old relay at
`choppercheck-flight-api.ornatehinny4.chatgpt.site` with code that lives here.

**Aircraft sources, pooled.** Every source that answers is used, not just the first: each visitor's browser asks
airplanes.live directly (it allows that and blocks Cloudflare), and this relay asks the rest at the same time:

- adsb.fi and airplanes.live (both refuse Cloudflare's addresses with HTTP 403 as of 27 Nov 2026; kept in case
  that changes, and skipped for a minute after each refusal)
- FlyItalyADSB (`FLYITALY_API_KEY`), every request
- adsb.lol (`ADSB_LOL_API_KEY`, optional), at most every 40 s per region to stay inside the key's 7,200/day

Each answer stays a separate feed with its own timestamp and credit; the site merges them by aircraft and keeps
the freshest position, so an aircraft heard by any one network is shown.

`/health` shows each source's last result.

Each region's answer is cached for 5 seconds, so all visitors share one upstream request. Weather (Open-Meteo
forecast + marine, and the airport METAR/TAF from aviationweather.gov) is cached for 5 minutes.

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
5. To switch the site over: **Settings → Secrets and variables → Actions → Variables → New repository
   variable** `FLIGHT_API_ORIGIN` = that URL, then re-run the Pages deploy. Delete the variable to switch back.

Keys stay in Cloudflare and are never sent to the browser or stored in this repository.
