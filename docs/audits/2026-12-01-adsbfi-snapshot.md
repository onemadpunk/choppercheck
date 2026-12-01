# adsb.fi feeder snapshot integration

The user authorised adding the existing receiver's free adsb.fi entitlement to
ChopperCheck's shared buffer. Baseline: main `8687673`, after PR #36. This work
does not enable paid services or spend AeroDataBox credit.

## Access and implementation

The [official documentation](https://github.com/adsbfi/opendata/blob/main/README.md)
permits personal non-commercial use with attribution/link, automatically
authorises contributing feeder IPs, and limits the full snapshot to one request
per 30 seconds. A bounded home-network probe at approximately 22:12 UTC returned
HTTP 200, 11,695 worldwide records, 390 positioned regional records and five
recognised regional rotary-wing records. That initial count did not establish
freshness, uniqueness or extra offshore coverage.

The supplemental Pi collector now has an independent, durable adsb.fi budget.
It reserves the next request before I/O, checks the contribution service, obeys
Retry-After and backs off refused access. Visitor counts and four map regions
cannot multiply requests. Full responses are bounded to 32 MB, parsed in memory
and reduced to regional positions before signing/upload. No worldwide history
is stored. Millisecond snapshot time minus `seen_pos` provides immutable
position time; `seen`, metadata and uploads cannot freshen an old position.

The existing signed ingest accepts three allowlisted sources within its
unchanged 750 KB body and 2,000-record/source bounds. adsb.fi cloud and Pi results
merge into one provider entry by original position age, retaining identity and
other providers. A healthy supplemental path clears that provider's cloud
unavailability label. Attribution remains linked in the existing feed credits
and is included in the data notice. The 45-second live and separate ten-minute
last-seen rules remain in effect.

## Verification and release

Focused Python/Worker tests cover milliseconds versus seconds, unknown/stale/
future positions, null fields, geographic reduction, durable pre-request
reservation, restart behaviour, numeric/date Retry-After, refused access,
three-source authentication and same-provider pooling without age renewal.

The [22:23:36 UTC paired sample](2026-12-01-adsbfi-comparison.json) found three
fresh rotary records within the four existing query circles. Two already had
fresh FlyItaly positions; UKP028 / G-POLA / 4062d2, an EC35 near 54.8004°N,
1.4317°W, was absent as a fresh position from all four relay replies. Its
adsb.fi position was 15.7 seconds old. This is a mainland example in a nighttime
sample, not evidence of extra offshore coverage. The browser-only airplanes.live
path was not included, so it does not prove a new aircraft versus the full
browser pool. No FR24 parity claim follows from this result.

Local TypeScript, lint, all 124 Node tests (including eight Python collector
cases), production build and Worker dry run passed. The Playwright-managed
binary was absent; phone/desktop Crew and normal smoke checks passed using the
already installed Chrome instead.
Deployment and Pi installation are pending; temporary SSH access has not yet
been restored. Do not describe the source as live from this preparation alone.
