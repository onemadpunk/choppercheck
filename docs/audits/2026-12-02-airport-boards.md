# Published airport and operator flight boards

The user authorised adding Sumburgh airport movement information and Aberdeen
operator schedules, while keeping ChopperCheck free. Baseline `7b8a32a`.

## Source checks

Bounded reads on 2 December 2026 used only official public pages and their
public board lookups. No competitor data/code, passenger endpoints, accounts,
paid APIs, subscription, new infrastructure or Pi access was used.

- [Sumburgh / HIAL](https://www.hial.co.uk/sumburgh-airport): two HTML tables,
  with flight number, scheduled day/month/time, From/To and status. The captured
  page parsed to **14 offshore helicopter movements**, including separate
  BHL60A departures to Glen Lyon and arrivals from Glen Lyon, both On Time.
  ULR81A's departure explicitly said Departed at 08:49. Airline LM rows were
  excluded. Several routes were blank and remain unknown.
- [Bristow](https://www.bristowgroup.com/flight-status): existing integration
  returned **12 Aberdeen** and **4 Sumburgh** rows. Sumburgh 60A said Delayed,
  STD 08:30, ETA 14:55 and no actual departure. This disagreed with HIAL's
  BHL60A On Time / 08:00 / 09:00 listings; the sources are not reconciled.
  These were separate requests, not a synchronised movement observation or
  proof of an aircraft's present location.
- [OHS](https://ultimate-aviation.net/flight-times/): existing integration
  returned **36 Aberdeen** and **5 Sumburgh** rows. Its update label was
  `Wednesday 02 December 2026 at 12:00:10`; it is preserved as published without
  assuming a timezone or replacing it with retrieval time.
- [NHV](https://flights.nhv.be/): the official frontend requests the public
  base list and `/api/public/schedule/ABZ`. Aberdeen returned HTTP 200 with an
  empty array. The frontend labels ScheduleDepartureTime and ScheduleArrivalTime
  ETD/ETA (estimated). A populated live response was not available to verify
  the mapping; strict synthetic tests cover it and schema/date mismatches fail
  closed rather than fabricate data.
- [Aberdeen Airport](https://www.aberdeenairport.com/flight-information/offshore-working/)
  directs users to Bristow, CHC, NHV and OHS boards. Its CHC link is the existing
  `https://aims-scheduler.chc.ca/FlightDisplay.aspx`; the direct request returned
  HTTP 504 and the web tool also could not open it. CHC remains a clearly
  labelled official-link fallback, with no imported or fabricated schedule.

## Behaviour

Crew / Flights / Flight boards and the existing Pro flight panel show the
same published boards. There are base/date/source controls, flight/destination
search, and airport departure/arrival filters. Airport movements stay separate
from operator rotations, avoiding an assumed round trip or overwritten status.
Source links, board date, retrieval time in UTC and source update labels remain
visible. Published flight times are not converted under an assumed timezone.

HIAL supplies no year or verified historical-date selector, so only the current
UK calendar day is supported and each row's day/month must match. Wrong-day
pages and changed headers fail closed. NHV is also current-day only and rows
must have a matching dated departure; missing/unrecognised fields fail closed.
Its two time fields remain estimates, regardless of status. HIAL actual times
require literal direction-appropriate Departed at / Landed at text; On Time
creates neither. Blank destinations stay unknown. Only recognised offshore
flight prefixes BHL, ULR, HKS and NHZ are imported from the airport board.

The persisted shared schedule cache and in-progress request sharing apply to
both new sources: one retrieval per source/base/date per 120 seconds, not one
request per visitor. Visible panels refresh every two minutes; hidden polling
stops. Saved results are labelled and expire after fifteen minutes. Changing
base/date cannot display a previous board under the new selection.

This adds published information when a radar position is unavailable. It does
not create positions, live-aircraft counts, ETAs, ground/readiness assumptions,
notifications, a rig assignment or automatic board-to-aircraft matching.
Airport data does not extend receiver coverage or resolve the FR24 gap.

## Verification and release

TypeScript, hook-order lint, **135 tests** and the production build passed.
Six new unit cases cover direction, explicit actual versus scheduled/estimated
times, date/schema rejection, NHV semantics and 100 mocked concurrent airport
readers sharing one source request. These are local tests, not upstream load.
Synthetic phone/desktop checks cover search, source conflicts, airport return
fields, current-only dates, NHV empty data, CHC fallback and Pro access. Release
status and actual live observations will be recorded after deployment.

[PR #39](https://github.com/onemadpunk/choppercheck/pull/39) is published from
`codex/airport-operator-boards`. The locally tested implementation is
`d1b7ee3cc2bd4c9264c885e194a0fb15c03e23e8`. The user authorised merging and
publication after checks; actual deployment remains to be verified.

## Initial publication and live validation failure

PR #39 merged as `fe9d6c77890c2e0783bf91059d021f2474b5bf8a`. Manually
triggered Checks run `46933882655` passed on `ec7b53c`. An earlier run failed
at npm install with a registry tarball 404, before application checks; the
tarball subsequently returned 200. Its retry stayed queued and a fresh run
completed successfully. Pages `46934101439` and relay `46934122402` completed
successfully. The actual browser loaded `index-BGovzDPF.js` and the new boards.

The live Sumburgh/NHV requests then returned HTTP 400 `Unsupported schedule`
from the shared collector; the existing Bristow request still returned 200.
Tomorrow's NHV request was rejected by the edge's current-day guard, showing
that the edge and collector rejection paths differ. Cloudflare's code view
confirmed the deployed source includes the new board metadata. An isolated
local workerd edge/DO date probe returned the expected ISO day and accepted
the request; it did not reproduce the production rejection. Deployment success
therefore did not establish a working airport integration.

The follow-up assembles UK date keys explicitly from year/month/day parts,
avoiding an implicit locale punctuation/order contract. The collector health
response adds its public calendar day and supported source names, and invalid
source/base versus date errors are distinguished. These expose no credentials,
receiver details or private location. Verification must establish the actual
live outcome; do not assume a root cause or claim the failure resolved merely
because local checks pass.

Follow-up local checks: TypeScript, lint, **136 tests**, build and all thirteen
phone/desktop Crew checks passed. The new regression exercises a locale whose
formatted date uses slash punctuation while its calendar parts are valid,
and checks the collector calendar diagnostics and dated rejection response.

## Verified live result

[PR #40](https://github.com/onemadpunk/choppercheck/pull/40) merged as
`fa9de14f56d623f0c6d7da15320d35efefb82e23`; Checks `46934811016` passed on
`0f970cff762de2456d81907e3e452c80592e744b`. Relay `46934990745` succeeded.
The manual Pages run `46935014273` was superseded by the automatic push run
`46935057435`, whose build, tests, smoke checks and deployment all succeeded.
An uncached 17:58 UTC site read returned `index-ZsBLwq7k.js`.

All five release board lookups returned HTTP 200 with the requested date:
Sumburgh airport 13 movements, Bristow Sumburgh 4, Bristow Aberdeen 11, OHS
Aberdeen 36 and NHV Aberdeen 0. HIAL's BHL60A row now explicitly published
Departed at 12:45 and Landed at 14:25. Bristow's 60A separately published
ATD 12:41, ETA 14:25 and Landed; its ETA remains estimated and no actual arrival
time is manufactured from its status. The different sources remain visible.

The actual browser displayed both Sumburgh movement directions, the Glen Lyon
search/arrival filter, the Aberdeen Bristow/OHS rows, NHV's explicit empty-board
message and CHC's official-link fallback. The same Sumburgh rows appeared in
the Pro panel, without horizontal overflow. Phone coverage is from synthetic
local/CI checks, not an actual mobile-network observation.

The new sources recovered during redeployment, but the original production
rejection was not reproduced locally and its exact cause is not established.
The collector calendar health field was absent in the initial successful
board probes, so those observations do not establish its exact running code
revision. Do not claim the locale formatting hypothesis as a proven root cause.
At 18:00 UTC the live health response did include the expected calendar day
`2026-12-02` and all four imported source names. The actual browser then loaded
`index-ZsBLwq7k.js` after a hard refresh and displayed the Glen Lyon arrival
filter with scheduled arrival 09:00 and actual arrival 14:25. The initial
cached app build remained functional; a refresh can be needed for the new
service-worker build.
The [release receipt](2026-12-02-airport-boards-release.json) preserves the final
canary and verification scope. No Pi access, paid service or new account was
needed. Published boards do not resolve the earlier ULR91X position gap.
