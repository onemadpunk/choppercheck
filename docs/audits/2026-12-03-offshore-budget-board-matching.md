# Offshore budget and flight-board matching, 3 December 2026

Baseline: main `5118945`; continuation of PR #42. The user requested offshore
priority, a free allowance lasting the month, and destination-based coverage-gap
context using the flight boards already integrated. This supersedes the original
24-hour/3,000-unit trial proposal without changing its unresolved activation
and provider-permission status.

## Monthly offshore collection

The optional Radixwave input remains part of the one shared `FlightPool` Durable
Object. North Sea demand selects `56.8,62.5,-5.5,6.5`; central Norway selects
`62,69,0.5,13.5` (south,north,west,east). Other regions do not trigger this source.
These offshore-focused rectangles include adjacent shore bases and coastal
fringes, not an exact sea-only filter. API responses include aircraft of all
types, capped at 250; subsequent helicopter filtering does not save units.

All visitors and both areas share one request cadence: at least 75 seconds
between data requests from 05:00–19:00 UTC and ten minutes otherwise. This is
a cost-priority window, not a restriction on nighttime flying. When both areas
are active each gets fewer queries than the global cadence. With no relevant
visitors there are no queries. Other sources continue their existing refresh.

The counter reserves a unit durably before each attempted data request, counts
failures conservatively, survives restarts and stops at 24,000 attempts per UTC
month. Verified account usage can lower that ceiling to leave 1,000 units unused.
The weighted time remaining in the calendar month can slow requests further.
Full-month simulations cover 28, 29 and 31 days, continued queries on the last
day, and reduced remaining allowance. The 31-day baseline allows at most
22,692 requests. Provider usage must confirm Free and no billed overage initially
and every fifteen minutes. No billing, upgrade, paid trial or card is configured.
The explicit current window ends on 1 January 2027; it is not standing access.

Cached positions retain original observation times. After 45 seconds, a fresh
response envelope can carry correctly increased `seen_pos` for the separate
ten-minute last-seen/ground context. This does not make the aircraft live again.
Health exposes areas, intervals, next request, reservations and snapshot ages.

## Current-board route context

Report details fetch only relevant supported operator/base boards using the
existing two-minute shared caches. Matching requires today's UK board date,
a retrieval within five minutes, an official configured source and exact
normalised callsign. A numeric board identifier may omit BHL, ULR or NHZ only
when the report's existing operator classification agrees with that board.
Suffixes and leading zeros are preserved. Airport rows require full callsigns.

The UI shows the matched published routes, source links, statuses and check
times on live, retained and ground helicopter details. A ground match remains
per-flight context, not a rig-summary assignment or a readiness instruction.
Unresolved stops, multi-stop rotations and conflicting outward/return rows do
not choose a leg. A destination can be selected from the resolved published
stops if the user knows it. That choice remains only in browser-session memory,
expires after ten minutes and never overwrites the aircraft's measured data.

Only an unambiguous two-stop route or a user-known published destination draws
a dashed route guide. Any position estimate is a separate hollow amber marker,
explicitly labelled ESTIMATE with the age of the last real report. It requires
an airborne report 45–120 seconds old, a reported speed of 40–190 kt and track
within 45 degrees of the destination. It follows a direct path at that speed,
stops at two minutes and at least three nautical miles before the destination.
Cancelled/completed boards, turnbacks, unknown motion, excessive distance and
mobile destinations without a recent AIS position cannot produce an estimate.
The guide itself can remain for up to ten minutes with its original report age.

Measured aircraft coordinates, observation times, trails, live counts and alerts
are unchanged. Lost coverage keeps the selected details visible with a clear
current-position-unknown message and suppresses stale geometric ETAs. No dispatch,
arrival, landing clearance or confirmed flight-to-rig assignment is inferred.

## Validation and bounded live evidence

- TypeScript, hook-order lint, all **155** normal tests and the frontend build
  pass. New tests cover monthly budgets, exact board identifiers, ambiguity,
  inactive rows, projection boundaries, cached observation ages and shared
  per-second spacing for usage checks plus aircraft requests.
- Worker bundle dry-run passes without deploying or provisioning a credential.
- Synthetic Crew smoke checks pass on phone and desktop, fifteen checks each.
  They include matched round trips, explicit known-destination selection, the
  separate estimated marker, last-real-report warning and exclusion from live
  markers. Screenshots and report are in ignored `tmp/crew-smoke/`.
- At 20:46 UTC the two new query rectangles returned HTTP 200 with 12 and 9
  aircraft respectively, neither truncated. This is a small nighttime geometry
  check, not daytime completeness or a whole-site coverage comparison. The
  captured North Sea helicopters included HKS165 and HKS55T.
- A bounded current Sumburgh board check around 20:53 UTC returned HTTP 200:
  ten airport movements, two Bristow rows and four OHS rows. Neither captured
  CHC callsign matched. Earlier Python-client requests were rejected; curl
  retrieved the same public endpoints successfully. No live match or new
  coverage gain is claimed from this sample.
- The scoped Gmail search found no reply to the already-sent Radixwave enquiry.
  No duplicate message was sent.

General phone/desktop rig, weather and crash smoke checks also pass. Software
checks do not establish schedule correctness, route certainty or flight safety.

## Activation remains outstanding

No Radixwave API key was sent to GitHub or Cloudflare, and production Radixwave
collection is not active. Automatic approval review rejected the earlier upload
because GitHub Actions was not explicitly approved as a credential destination.
The prepared workflow needs explicit approval for private repository Actions
secrets in `onemadpunk/choppercheck` and the existing private Cloudflare
`choppercheck-relay` Worker secret. Do not retry via another route without that
approval. The encrypted local key remains excluded from Git.

The provider's own-network/partner provenance and permission for the public
buffer are still awaiting clarification. The user's request to trial the feed
does not resolve that distinction. Do not claim that this code has closed the
missing-helicopter gap or that all API positions carry redistribution rights.


## Release verification, 21:07 UTC

[PR #42](https://github.com/onemadpunk/choppercheck/pull/42) merged as
`eff54625cc2342e62868e2629779ce5b57c816f8`.
[PR checks](https://github.com/onemadpunk/choppercheck/actions/runs/47202035614),
[relay deployment](https://github.com/onemadpunk/choppercheck/actions/runs/47202604522)
and [Pages deployment](https://github.com/onemadpunk/choppercheck/actions/runs/47202604609)
all succeeded, including the new mobile visibility assertion. At 21:07 UTC the
live HTML served `./assets/index-CXiFQUFE.js`; that bundle contains the board
match, known-destination control, coverage-gap warning and two-minute estimate
text. The public data notice has the monthly end date. This verifies the released
code, not an actual current board match or a newly received helicopter.

Live relay health confirms Radixwave `disabled`, `not collected`, zero reserved
units and no snapshots. The source was not activated and no credential was
provisioned. At 21:06 UTC the zero-unit provider usage endpoint confirmed Free,
5 of 25,000 units used, and `overage_billed: false`; this includes the earlier
private tests. The credential-destination approval question is still pending.
See the [machine-readable release receipt](2026-12-03-board-budget-release.json).
