# Project handover

10 December work: the user rejected page-specific logos and navigation, and
asked for a flights-only marker view and faster first aircraft display. The
[navigation plan](NAVIGATION.md) defines one shared header and primary menu,
fixed Tools/return positions, and preserved direct weather access. See the
[implementation/check report](audits/2026-12-10-navigation-flight-map.md).
Live in PR #59 (`4303d7d`): CI and Pages passed. The isolated 10:24–10:25 UTC
phone/desktop public checks confirmed shared navigation, deep-weather return,
persisted flights-only visibility and all seven forecast cards. See the dated
[release receipt](audits/2026-12-10-navigation-flight-map-release.json).
The loading change publishes partial results earlier; it does not change free
allowances, polling intervals or aircraft coverage.

Phone follow-up live in PR #58 (`93121de`): the user showed that PR #57 was loaded but still
covered too much map. Do not diagnose that screenshot as a stale build or
claim that the first compacting pass solved the usability issue. See
[follow-up scope and acceptance](audits/2026-12-06-phone-map-followup.md).
Preserve direct weather, saved locations and installation/aircraft controls.
Its dated [release receipt](audits/2026-12-06-phone-map-followup-release.json)
records the 6 December public checks; availability must be checked again when needed.

6 December repair live in PR #57, merge `eaacb88`: three reproduced calculation defects
(circular wind direction, incomplete daily assessment, following-swell angle)
and phone map space. See [scope and checks](audits/2026-12-06-weather-math-phone-map.md).
Preserve direct weather/installation filters and all existing map actions.
This does not validate the remaining vessel/weather heuristics or thresholds.
All 220 tests, normal browser smokes, CI and Pages passed. At 16:26 UTC the
public bundle matched; isolated 390×680 Pro/Crew checks saw all seven complete
day cards above the footer and usable map controls. See the
[release receipt](audits/2026-12-06-weather-math-phone-map-release.json).

User correction: preserve direct access, not only feature presence. The user
rejected tidying by hiding useful information or adding steps. In particular,
selecting Glen Lyon and seeing its seven-day overview must remain obvious and
quick. Check action count and the information visible on arrival, not just
whether a feature still exists somewhere in the DOM.

Direct weather access repaired and live in PR #56, merge `c78e755`:
[scope and acceptance checks](audits/2026-12-05-direct-weather.md).
Explicit seven-day shortcuts, calendar-first weather, the complete phone week,
scroll reset on deliberate reopening and the desktop quick location selector
restore the main path. Forecast calculations and budgets remain unchanged.
All 217 tests, eight access cases, existing smokes, CI and Pages passed. At
00:02 UTC on 6 December the public bundle matched, and a disposable phone
browser opened Glen Lyon's complete seven-day week with one weather action in
both Pro and Crew. All seven cards were visible without scrolling; deliberate
reopening returned from deep details to the week. Home-rig choice was retained
and the user's profile was not used. See the
[release receipt](audits/2026-12-06-direct-weather-release.json).

Pro flight-panel/header polish live in PR #55, merge `e5f051c`:
[scope and checks](audits/2026-12-05-flight-panels.md).
Secondary controls are grouped in Tools; phone location/region controls and
readable aircraft/operator selectors replace clipped controls. Existing map,
weather, journey, pinning and source semantics stay available. This is a
frontend change with no new coverage or quota policy. All 217 tests, five-size
panel checks, existing browser smokes, CI and Pages passed. At 23:09 UTC an
isolated public phone browser confirmed the bundle, Tools bounds/Escape,
filter/reset actions and keyboard opening of RYR4315. It displayed 14 airborne
cards, zero ground reports and explicit partial coverage; this is not a complete
coverage claim. Home-rig choice remained intact and the user's profile was not
used. See the [release receipt](audits/2026-12-05-flight-panels-release.json).

Journey consolidation live in PR #54, merge `078b130`:
[behaviour and verification](audits/2026-12-05-journey-view.md).
Flights has an optional My journey tab in Crew and Pro, with up to six
browser-local published flights/manual connections, ordering and explicit
source/status labels. A published row alone does not establish transport type;
manual fixed-wing connections do not gain invented schedules. Fresh dated
callsign matches can open existing aircraft reports, including ground context,
without confirming the flown leg or changing saved traffic filters/home rig.
Official resources remain available in a compact disclosure. The existing
two-minute schedule cache is reused; flight quota policy and relay are unchanged.
All 217 tests, local browser checks, CI and Pages passed. At 21:37–21:39 UTC
the public bundle matched and an isolated phone browser displayed both tabs,
all resource links, and a manual test connection across reload/Crew/Pro before
removal. Sumburgh's three retrieved boards were empty at night; a populated
published-leg save/match is tested synthetically, not established by that live
sample. See the [release receipt](audits/2026-12-05-journey-release.json).
Broader polish, quota
prioritisation and full factual review remain separate work.

Tracking-gap improvement live in PR #53, merge `068aee4`:
[implementation and daytime comparison](audits/2026-12-05-tracking-gaps.md).
The first requested slice adds separate faded movement through two minutes,
clearer report/estimate labels and the next shared coverage-check status.
The 13:49 UTC comparison found HKS343 airborne and BHL45D on the ground
only in Radixwave among checked inputs, including direct Airplanes.live.
All 209 code tests, local browser checks, CI and both deployments passed.
At 14:24–14:25 UTC the public app/metadata matched, and an isolated phone
browser displayed HKS18F's 24–25-second real report, estimated-movement
label and EST marker without page errors. Existing cap/expiry remain intact.
See the [release receipt](audits/2026-12-05-tracking-release.json).
Journey consolidation is implemented separately above; broader polish, quota
prioritisation and full factual review remain separate work.

Night coverage scout live in PR #52, merge `792753b`:
[policy and checks](audits/2026-12-04-night-coverage-scout.md).
The user requested a one-minute shared comparison scan, clarified as roughly
two minutes per area with both offshore rectangles active. Night scouts use
released surplus; fresh airborne helicopters absent from loaded browser feeds
can enable ten-second global follow-up. Day priority/bursts remain unchanged.
Hard cap, reserve, Free verification, idle expiry, backoff and 1 January expiry
remain. All 202 tests, CI, Pages and Worker deployment passed. Bounded live
checks at 01:50–01:53 UTC on 5 December confirmed the new browser code and
Norway / North Sea / Norway snapshots about one minute apart, 123 seconds
between Norway snapshots. No extra airborne helicopters appeared in the
sample; ten-second follow-up is tested synthetically, not claimed from a live
helicopter. See the [release receipt](audits/2026-12-05-night-scout-release.json).
The user's subsequent question about keeping aircraft moving during slower
updates was answered: normal extrapolation is ten seconds, and some matched
published routes have a separate 45–120-second guide. A broader faded
speed/heading estimate with explicit age/uncertainty was discussed then;
the subsequent implementation is described above.

Aircraft identity/photo improvement live in PR #51, merge `e11350e`:
[implementation and release state](audits/2026-12-04-aircraft-directory.md).
A free shared Mictronics snapshot, checked G-XSAS correction, missing-field
enrichment and repaired registration-photo fallback are implemented. The
specific G-XSAS photo is still unavailable from the checked photo APIs;
no photographer image was copied or permission email sent. Keep reference
identity separate from live position time and owner separate from operator.
All 191 tests, phone/desktop checks, CI and Pages passed. Public app, manifest,
real shard data and licence were verified at 22:16 UTC without using the user's
browser. The report/receipt record the exact source snapshot and weekly schedule.
The user separately reported missing G-XSAS positions; community feeds lacked
it in the checked sample and night Radixwave snapshots had aged out. A proposed
ten-second surplus-funded night mode was explained (about 10/20 seconds per
one/two active areas, plus latency; less backlog for later day bursts). Their
allocation preference was pending at that point. The subsequent one-minute
scout request is implemented separately above.

Previous read-only investigation: [G-XSAS identity/photo gaps](audits/2026-12-04-aircraft-identity-gaps.md).
The live feed lacks identity fields; ADSBDB and the checked community exports
also miss this aircraft. The report records a free-directory/correction plan,
unused ADSBDB registration/type fields in the current dossier, the photo
fallback ordering issue and photo permission limits. No implementation is
included, and HexDB's paid public-site access was ruled out.

Ireland weather extension live in PR #50, merge `ba36c6b`:
[48-point coverage and verification](audits/2026-12-04-ireland-weather.md).
The southern rows now include western Ireland with the same 48-location
request shape; northern offshore rows retain their original points. Southern
spacing is wider. All 180 tests, phone/desktop checks, CI and Pages passed;
public HTTP assets and Ireland-grid code matched at 21:07 UTC. See the linked
report and release receipt for quota limitations and verification scope.

Weather-event colour correction live in PR #49, merge `aea90ff`:
[4 December findings and implementation](audits/2026-12-04-weather-events.md).
Keep triggered conditions, natural thunderstorm signals, generic showers
and reported strikes visibly distinct. The user also asked about expanding
weather coverage while remaining free: the existing sparse fixed grid and
absence of a global weather budget are documented in that report. This
colour change did not expand the area or increase provider requests. CI and
Pages passed; public HTTP assets/labels matched. The subsequent Ireland
extension above is separate. No shared browser was used for these checks.

Latest interface release: [map filters and shared navigation](audits/2026-12-04-map-filters-and-polish.md),
[PR #48](https://github.com/onemadpunk/choppercheck/pull/48), merge `52896ce`.
CI and Pages deployment succeeded. The public browser verified multi-company
choice/reload, favourites, the new map layout and full Glen Lyon weather access
at 18:56–18:57 UTC on 4 December. The [release receipt](audits/2026-12-04-map-filters-release.json)
records the check scope and limitations.
The user authorised a gradual polish that preserves features, the current
identity and the weather workflow. Favourites / All / multi-company map
controls, remembered browser choices, label collision avoidance and consistent
Crew navigation are the first slice. Do not replace this with a wholesale
redesign, mandatory role selection or an FR24 copy. This is a first bounded
tidy-up, not a claim that every interface panel has been restyled.

Post-release browser correction: the live QA visit used `?new=1`, whose
existing behaviour saves Crew view in the shared browser profile. The user
then found the normal address opening Today instead of the familiar map.
The agent-created preview tab was closed, original layout restored with
`?new=0`, and the plain root URL verified to retain the original map/sidebar
and new installation controls. No global default or production code changed.
Future browser checks must isolate or restore saved view preferences.

Latest release: [HKS18F and Norwegian refresh-gap repair](audits/2026-12-04-refresh-gaps.md),
PR #47, merge `5b4073a`. All 166 tests, phone/desktop checks and both deployments
passed. Faster daytime collection uses accumulated unused elapsed-month
allocation, preserving the existing monthly cap, Free checks, expiry and
original report times. The [release receipt](audits/2026-12-04-refresh-release.json)
records fresh HKS18F, NHZ631 and multiple Norwegian reports at 13:25–13:26 UTC.
A later browser check displayed fresh NHZ631, NOR782, NOR594 and HKS434.
The earlier NHZ631 satellite-only inference was too definite: FR24 labelled
an earlier segment as satellite, but Radixwave later carried fresh reports
for the same aircraft. Surplus exhaustion, occasional stale reports and
missing upstream coverage still prevent any FR24-parity claim.
The independent [Airplanes shared-buffer PR #46](https://github.com/onemadpunk/choppercheck/pull/46)
is tested and remains draft pending the approved provider enquiry's reply;
it is not the fix for satellite-only reports.

Previous release: [Radixwave through the Pi with a shared offshore budget](audits/2026-12-04-radixwave-pi-transport.md), completed 4 December. PR #43 diagnosed the Cloudflare HTTP 403; PR #44 moved only provider requests onto the existing signed home collector; PR #45 made recent area demand survive object restarts. Final code release is `312efd8`. All 163 tests, 14 Python collector tests, phone/desktop checks, Worker validation and both deployments passed. The [release receipt](audits/2026-12-04-radixwave-pi-release.json) records the bounded live evidence.

**Verified production improvement:** at 10:25:56 UTC the North Sea response contained seven fresh helicopters absent from the checked full existing pool: two airborne (ULR92G / G-VINT and HKS167 / LN-OQP) and five explicitly on the ground. Airplanes.live direct, FlyItaly, ADSBHub and adsb.fi were included, with valid HTTP 200 replies. The actual Crew / Flights / Loaded coverage view also displayed fresh Radixwave reports. This establishes additional coverage in that sample, not all-FR24 parity or continuing coverage of every aircraft. Ground context still does not confirm passenger collection or a rig assignment.

The collector is live, uses the two offshore rectangles and shares one durable quota, pacing and expiry across visitors/areas. The Pi receives one-time signed-channel jobs; it does not create a second independent allowance. Recent demand is durable with a two-minute idle expiry. API keys are private in the authorised GitHub/Cloudflare stores and owner-only Pi configuration. Earlier automatic approval blocks were resolved by explicit user approval; do not ask those same permissions again. Temporary PC-only SSH setup access was removed after verification, and key-only denial confirmed. The existing collector is enabled with linger; ADSBHub/adsb.fi uploads and receiver operation remain healthy. A pre-update script backup is preserved.

At 10:29 UTC the provider confirmed Free, 15 of 25,000 units and no billed overage (provider meter as of 10:29:02). The central ceiling was 23,994 attempts after accounting for six private-test units, with nine production reservations and 1,000 provider units reserved. Day/night reservation cadence is at least 75/600 seconds, shared across both areas; actual publication includes Pi upload latency. The explicit window ends 1 January 2027. Do not silently extend the window or choose a paid plan.

Provider own-network/partner provenance and public-buffer clarification remain pending; the latest scoped mailbox check found no reply to the already-sent enquiry. No further message was sent. The user's requested trial and credential approval are not a new provider licensing grant.

[Flight-board route matching](audits/2026-12-03-offshore-budget-board-matching.md) remains live from PR #42. Exact current identifiers provide published route context; ambiguous legs stay unknown, and separate 45–120-second estimates never renew observations or confirm dispatch/landing. To inspect general helicopter context beyond the selected rig's 50 NM filter, choose **Flights → Loaded coverage**.

Latest API result: [3 December successful free Radixwave test](audits/2026-12-03-radixwave-free-api-test.md).
The user created/confirmed the Free account and authorised one private test
key. Two targeted API lookups returned fresh changing HKS38N / G-EMEH
positions, while the checked existing feeds/relay lacked it. The regional
API query also returned helicopters; it is not a count of newly covered gaps.
The console confirmed Free, 3 of 25,000 units and nothing billed. Credentials
are encrypted locally and excluded from Git. No Pi feeder or production
integration changed. The target's `type: other` does not identify licensing
provenance: same-observation reuse rights and public-buffer permission still
need clarification. At the user's explicit request, an enquiry was sent from
their Gmail to `hello@radixwave.com` at 12:41 UTC on 3 December. Subject:
`ChopperCheck: identifying reusable positions in the free API`. It asks for a
provenance label/filter or own-network-only endpoint, whether the observed
HKS38N positions are reusable, and whether a private regional collector with
up-to-ten-minute caching and public map JSON is allowed on Free/free Feeder.
Gmail's sent confirmation and SENT-labelled message were verified. No reply
was checked or permission inferred. Do not send a duplicate enquiry.

Latest positive coverage lead: [3 December adsb.win follow-up](audits/2026-12-03-adsbwin-coverage-followup.md).
At approximately 11:51–11:54 UTC adsb.win displayed a fresh moving HKS38N /
G-EMEH position while the existing public feeds and North Sea relay had no
matching record at 11:52. This updates the earlier negative search result;
it does not fix the live site. Own-network versus display-only partner
provenance, availability of those positions through the API, and no-cost
permission for ChopperCheck's shared buffer remain unresolved. Radixwave has
published free plans, but no account, key, feeder, outreach or integration
was created. Investigate this demonstrated lead before installing more feeds.

Latest wider source search: [3 December additional network inventory](audits/2026-12-03-unexplored-position-sources.md).
The user requires demonstrated additional helicopter coverage before another
feeder/account is worthwhile. 1090MHz UK and ADSBItalia have published access
offers, but both remain coverage-unproven and need public-buffer permission;
they are recorded, not recommended installations. A current HKS38N /
G-EMEH segment was absent from the checked existing feeds and AvioADSB; map
checks of additional networks did not supply a verified current fix. Wingbits,
PlaneTrack, OGN and other smaller sources have separate documented conditions.
No provider was contacted and no account, feeder, paid plan or integration changed.

Latest coverage evidence: [3 December daytime comparison](audits/2026-12-03-daytime-coverage.md).
HKS430 was fresh in the actual site through airplanes.live, while HKS16A /
G-EMEK remained absent from the checked sources during a changing terrestrial
ADS-B segment displayed by FR24. Individual Airframes archive searches did
not return messages for G-EMEK or G-MCSN. Contributor history is accessible,
but CSV exports stalled; no FR24 data was ingested. No new free source or
coverage fix was established, and no production code or paid service changed.

Baseline: main `e79221d`, audited 30 November 2026. Read the [audit](audits/2026-11-30.md) for evidence and limitations.

## Intent and current priorities

The original AI Studio brief called the app **DeckWatch Radar**. The live product is **ChopperCheck**. The user works offshore and wants to track helicopters arriving at/leaving installations and returning to shore, starting with British and Norwegian waters and West of Shetland. Weather, a crew-change view, helicopter filters, proximity rings and estimated transit information are central to that goal.

The user has confirmed that the service is live and people use it. The current task is to reconcile previous AI work, assess existing documentation and test what works before adding more features. The following preferences were established during this handover:

- Preserve the existing service and understand its behaviour first.
- Pool networks for wider coverage. An aircraft absent from one network can still be present in another.
- The user is willing to feed more networks if that provides useful shared helicopter data. Extra feeds should be measured before promising better offshore coverage.
- FlyItalyADSB is important because its feeder allowance can support five-second shared updates. The buffer should serve visitors from ChopperCheck's cached data.
- Keep UKMO as the default weather selection. The existing `UKMO UKV` button selects `ukmo_seamless`, combining UKV and Met Office global data; the user confirmed this is the existing single selection. Do not add a duplicate selector.

## What the supplied history establishes

The user supplied an initial Gemini brief, a broad feature overview, previous Claude chat excerpts and a Pi setup transcript. These explain intent and prior decisions, but they are not a deployment inventory. Commit identities alone do not reliably attribute every line to a particular AI. The table below uses observable GitHub changes rather than guessing authorship.

| Period/change | Repository evidence | State at audit |
| --- | --- | --- |
| Initial radar empty-map repairs | [PR #1](https://github.com/onemadpunk/choppercheck/pull/1), [#2](https://github.com/onemadpunk/choppercheck/pull/2) | Merged; separate region requests and aircraft retention while panning |
| Earlier wind/sea-state proposal | [PR #3](https://github.com/onemadpunk/choppercheck/pull/3) | Closed without merging; do not revive it as an outstanding fix |
| Limits, turnbacks, observations, forecast gaps, clearer labels and base outlook | [PRs #4–19](https://github.com/onemadpunk/choppercheck/pulls?q=is%3Apr+is%3Amerged) | Merged; compare any old chat claim with current code |
| Own Worker and source credits | [PR #20](https://github.com/onemadpunk/choppercheck/pull/20) | Merged |
| Backup combination and pooling | [PR #21](https://github.com/onemadpunk/choppercheck/pull/21), [#25](https://github.com/onemadpunk/choppercheck/pull/25) | Merged; pooling is already implemented |
| Aircraft tapping, crash fixes, weather persistence and checks | [PR #22](https://github.com/onemadpunk/choppercheck/pull/22), [#23](https://github.com/onemadpunk/choppercheck/pull/23), [#24](https://github.com/onemadpunk/choppercheck/pull/24) | Merged |
| New Today-screen preview and identity/photo persistence | [PR #26](https://github.com/onemadpunk/choppercheck/pull/26) | Merged; new screen remains behind `?new=1` |
| Additional rescue spots, updated SAR assumptions/aircraft decoding and generic first visit | [PR #27](https://github.com/onemadpunk/choppercheck/pull/27) | Open, unmerged; direct GitHub API reported `mergeable: true`, `clean` during audit |
| Expanded registry | `10f4d85`, 30 November | On main |
| Mobile rig AIS | `28cc46d`, 30 November | On main |
| Buoy observations and nearby vessels | `a1cdb1c`, 30 November | On main; latest successful relay deployment used this commit |
| ULR identification as OHS and local proxy update | `e79221d`, 30 November | On main; latest successful Pages deployment used this commit |

The PR search summary initially gave a different mergeability result for #27. The direct PR endpoint is the evidence recorded here. Recheck the PR before acting; mergeability can change.

## What needs correcting in the broad feature overview

- The crew board shows observed aircraft, proximity and user filters. It does not import/match operator schedules or establish a confirmed shore-to-rig route. Operator schedule links are separate.
- Nearby aircraft and calculated ETAs are not confirmation that a helicopter is inbound to that rig.
- Deck motion and offshore cloud bases include model estimates; they are not vessel HMS readings or direct cloud observations.
- The current turnback threshold is 10 NM, and the track does not establish the reason for returning.
- Mobile-rig positions update in running application state. The claimed offline persistence of the last AIS fix is not implemented in that path.
- At the baseline the SAR code returned distances, estimated transit times, an unsupported transfer assessment and lunar information. The subsequent [Glen Lyon correction](fixes/2026-11-30-sar-reference.md) removes all transfer-method verdicts; it does not implement a measured fuel/Bingo/loiter calculation.
- The Pi sends observations to several networks. There is no Pi-to-website collector service, tunnel or SSH deployment recorded in this repository.
- Four configured providers do not guarantee four successful live responses. Extended auditing observed both single-source and two-source relay snapshots.
- Public data attribution metadata still describes the old relay and obsolete backup quota policy. `metadata.json` still names DeckWatch Radar and a Gemini server capability; no such server is present in the current package/source setup.

## Receiver handover, without private details

The user has a home Pi in Alloway/Ayrshire with readsb and tar1090. The supplied 27 November setup log reported active feeds and MLAT clients for adsb.fi, adsb.lol, airplanes.live, TheAirTraffic and FlyItalyADSB. This was a point-in-time service check, not proof of current network ingestion or API entitlements.

During the session, the local tar1090 endpoint was reachable and returned ADS-B aircraft. SSH responded but the attempted key-based login was not authenticated. No remote configuration was changed. Credentials, receiver IDs, the private IP and exact antenna coordinates are intentionally not copied here.

TheAirTraffic is already fed by the Pi but is not a ChopperCheck data source. ADSBHub was identified as an additional feeder-exchange option; account status was not established and no setup was performed. Neither should be treated as installed website integration.

## Where to resume

1. Read the ordered findings in the audit. Restore atmospheric weather availability and fix discarded restrictions; both affect the actual weather experience.
2. Complete the shared aircraft buffer: combine concurrent misses, establish a global collection/quota strategy, and record actual provider entitlements and usage without keys.
3. Verify pooling from an ordinary visitor's connection, including offshore/shared-IP behaviour, rather than relying on the home feeder connection.
4. Review #27 against current main and verify its factual assumptions before merging. It is a separate change, not a repair for pooling.
5. Measure remaining missing-aircraft cases against raw network observations, then assess additional networks. Do not infer a satellite-only gap from a missing map marker alone.

This handover adds documentation and diagnostic tools. It does not merge old PRs, alter helideck limits, install feeders or deploy application fixes.

A subsequent [focused PR #27 review](audits/2026-11-30-pr27-review.md) verified several source-backed corrections and found remaining contradictory base labels, dropped airport shortcuts and an over-specific B77L aircraft name. Read that review before approving the PR.

## Subsequent authorised repair and factual review

The user requested a site-wide factual check, identified missing smaller airfields and approved correcting the discovered location errors. The [factual ledger](audits/2026-11-30-factual-review.md) covers all baseline registry records with explicit verification gaps. Heidrun and Tern positions are corrected in code; Cumbernauld and Kirkwall details/nearby observations are updated. Current certificates and operational metadata are still required for many other facts. Additional island-airfield completeness candidates are recorded, not assumed to be ADS-B feeders or approved alternates.

The user also explicitly prioritised helicopters visible on FR24 but missing here. The [HKS38N/HKS977 trace](audits/2026-11-30-helicopter-trace.json) established terrestrial ADS-B examples, a 45-second-cutoff case and a fresh OpenSky observation. Do not repeat a blanket satellite-only explanation. OpenSky's current terms require written agreement for live integration; the request is drafted but unsent.

The [pooling repair](audits/2026-11-30-pooling-fix.md) adds global collection coordination, concurrent cache-miss sharing, persistent cooldown/reuse state, partial-source reporting and cache-order correction for weather. It has local tests and native runtime validation; check actual deployment and hosting/account state before describing it as live. It does not extend the existing geographic query regions or resolve every missing helicopter.

The user then reported a winching recommendation as a way home from Glen Lyon. [The targeted correction](fixes/2026-11-30-sar-reference.md) removes all forecast-selected winching, rescue approach and landing verdicts. [PR #29](https://github.com/onemadpunk/choppercheck/pull/29) was released independently of the larger relay changes at main `9a5bcd5`; [Pages deployment](https://github.com/onemadpunk/choppercheck/actions/runs/46485008557) succeeded. The published Glen Lyon Pro panel was checked with its Tuesday rough-weather forecast: routine operator guidance was present and transfer verdicts absent. The [HTTP bundle receipt](audits/2026-11-30-sar-release.json) records delivered assets at 18:33 UTC. The audit branch passed 101 tests; the isolated release branch passed 91 tests (baseline 86 plus five panel regressions), TypeScript, lint, build and phone/desktop smoke. The difference is the ten pooling tests, not omitted release failures. This release does not resolve the other factual, weather or aircraft-coverage findings.

The user also compared Offshore Data Atlas and Choppers App, then reiterated the latter's more professional appearance, easier use and additional aircraft. [The comparison observations](audits/2026-11-30-comparisons.md) now include a loaded schedule-board comparison and paired HKS463/LN-OQU observation at approximately 18:47 UTC, with [bounded source probes](audits/2026-11-30-choppers-paired-check.json). They separate concrete usability/schedule integration advantages, stale/retained aircraft and unverified feed provenance. Product priorities and acceptance checks are recorded as recommendations; no replacement design has been implemented. Neither comparison establishes complete live coverage or authorises reusing another site's private endpoints.

## Continued implementation after comparison

The user asked to continue after the comparison. The [crew-dashboard report](audits/2026-11-30-crew-dashboard.md) records the resulting implementation and verification. It extends the existing Today preview, integrates public Bristow/OHS boards, keeps retained helicopter reports separate from live traffic, adds central Norway queries, fixes individual restriction persistence and reduces unnecessary forecast requests. CHC/NHV remain official links, and no competitor code/private endpoints are reused. The app metadata and data notice have now been corrected. Earlier statements in this handover about missing schedule import, unchanged query geography and metadata debt describe the baseline, not these later changes.

The existing Cloudflare dashboard was already authenticated and verified read-only as Workers Free; no upgrade or billing change was made. FlyItaly fast collection requires actual upstream limit headers, with conservative pacing otherwise. The release report must distinguish tests, synthetic browser checks, live canaries and remaining gaps. PR #27 remains separate and unmerged. The broader factual review is still incomplete; do not equate this product improvement with operational validation or complete FR24 coverage.

## Current released state

PR #28 is merged and deployed at `d1a4d7d`; the [crew-dashboard release section](audits/2026-11-30-crew-dashboard.md#released-and-checked-live) and [production receipt](audits/2026-11-30-crew-release.json) supersede earlier pending-deployment language. Both deployment workflows succeeded (Pages on its second attempt). Live FlyItaly headers confirmed its feeder allowance of 300/minute and 10 million/month; the global collector/storage, central Norway query, Bristow Aberdeen and OHS Sumburgh boards were checked. Actual desktop/phone Crew view was verified. The other relay feeds still returned refusals/rate limits at that sample; the browser supplied airplanes.live directly. Full FR24 parity, NHV/CHC import, the broader factual ledger, AIS freshness and dependable atmospheric weather remain outstanding. Resume from those findings rather than repeating the completed pooling/UI repairs or the old SAR proposal.

The user subsequently reported missing/hard-to-find Glen Lyon details. The [focused navigation correction](fixes/2026-11-30-rig-details.md) restores direct full-detail access from rig names, picker and map, retains crew navigation, and fixes the reproduced hidden-map weather-route crash. Its regression checks open weather before ever visiting the map; the earlier smoke did not cover that ordering. Check its PR deployment follow-up for release status.

## Additional feed access, 1 December 2026

The user authorised both ADSBHub setup/testing and the OpenSky no-cost permission enquiry. The [OpenSky request](OPENSKY-REQUEST-DRAFT.md) was sent from the user-selected mailbox using a compose-only Gmail view; **Message sent** was verified. Earlier “unsent” statements are historical. The user subsequently supplied OpenSky's conditional response: qualifying personal, non-commercial public websites have implicit permission while feeding OpenSky, within credit limits, and no further written confirmation will be supplied. The user explicitly confirmed the no-commercial-entity/no-payments conditions. Active feeding and a private authenticated API query have now been verified, as described below. No OpenSky website integration is enabled.

The user completed ADSBHub account registration and login. The authenticated bare-domain Settings tab was verified; an older `www` registration tab had misleadingly remained unauthenticated. Use the authenticated tab rather than asking for another login. With the user's explicit permission to share the receiver's existing coordinates, a station was registered using Linux, SBS and outbound Client mode. The account's shared-data format was changed to SBS and its home connection added to the data-access list. **SAVE is successful !** was observed, and the saved profile and station configuration were checked after reload. The station mode is represented by the label's `active` class; its radio's `checked` property alone is misleading after reload. No password was changed.

The user then opened a new Pi shell and installed the temporary, PC-restricted SSH authorisation. Authenticated SSH worked. The ADSBHub contribution was installed as an enabled user service, with the existing user manager's `Linger=yes` verified. The station statistics subsequently displayed four locally received aircraft with recent message counts; the aggregate on port 5002 also became available. The readsb configuration does not enable forwarded MLAT. All five pre-existing feed services remained active. The [receiver files and operations notes](../scripts/pi/README.md) describe the setup and rollback. The public-IP configuration works now; automatic ADSBHub dynamic-IP updating has not been configured. Do not publish station credentials, private addresses or precise home coordinates in the repository.

A short early sample had no decoded local aircraft and the aggregate connection was initially closed. Subsequent decoder statistics showed recent accepted messages, so this was not treated as a proven receiver fault. Do not retune the existing receiver or claim all reception is broken from a quiet sample.

The user completed OpenSky registration, authorised API credential creation/private storage, and ran the prepared sudo installer. The official arm64 package `2.1.7-1` was installed alongside readsb using its existing Beast output. OpenSky assigned a receiver serial automatically; **My Sensors** displayed **Online** and **Approved** in the correct account. OAuth succeeded from the Pi, and one broad regional query returned 1,022 state vectors with **3,996 credits remaining** from the standard 4,000-credit allowance. Enhanced 8,000-credit feeder status is not yet verified. Credentials are in a private owner-readable Pi configuration file; no values are in this repository. The feeder does not require the API credential.

The [bounded comparison receipt](audits/2026-12-01-feeder-access.json) records an 18-second ADSBHub sample paired with the existing relay. BHL76E, BHL51F, HKS16B and DOC33 were already fresh in ChopperCheck's relay. DOC03 was outside the configured query circles. This establishes working aggregate access, not an additional missing offshore helicopter or FR24 parity. ADSBHub contained short/invalid identifiers, and OpenSky returned known helicopter callsigns with unknown category and sometimes old position times despite newer contact times. Before adding either to the shared website buffer, validate identifiers, keep actual position timestamps, enrich type metadata and preserve existing multi-source pooling/expiry rules. No ongoing API collector or website data-source change was installed in this access phase. The temporary SSH authorisation was removed after verification; a subsequent key-only connection was denied, as expected.

## Shared supplemental buffer, 1 December 2026

The user then requested immediate integration. The [integration report](audits/2026-12-01-supplemental-buffer.md) describes the signed Pi uploads, separate global storage, original-timestamp handling, bounded type enrichment and preserved existing pooling. Temporary SSH access was restored by the user specifically for this work. The two-minute OpenSky schedule uses its verified standard allowance; visitor refresh does not multiply collection. Local tests and a real signed native-runtime sample passed. Check the [PR #32 release follow-up](https://github.com/onemadpunk/choppercheck/pull/32) for CI, deployment, actual source activation and live comparison receipts before claiming this code is live or that missing helicopters are resolved.

## Supplemental feeds released and verified

PR #32 merged at `891041acccb73179fb67ef49ee1e4e34706bf673`; its Checks, relay deployment and Pages deployment succeeded. The Pi collector is enabled and uploading successfully. Both new feeds appeared in all four regional responses alongside FlyItaly, with healthy source ages. Two paired samples and the actual desktop Crew/Flights view are in the [release receipt](audits/2026-12-01-supplemental-release.json). The live browser loaded `index-H0AZboWJ.js`, listed the new sources and displayed 19 fresh helicopters in Loaded coverage without errors/overflow; local phone/desktop smoke also passed. No extra recognised fresh helicopter was unique to the supplemental feeds in those samples, so do not claim the FR24 gap is solved. The browser direct airplanes.live path can supply aircraft outside that relay-only comparison.

A follow-up extends bounded metadata lookup candidates to Norwegian `NOR` callsigns observed in the live view (plus BNO/LTR); it still uses returned type, not callsign, for physical classification. The Python tests cover both a positive type lookup and an unknown result. The relay public verifier is intentionally public; OAuth/signing keys remain private on the Pi. Temporary SSH access is to be removed after final verification. Automatic ADSBHub dynamic-IP updating remains an operations limitation if the home public IP changes.

## ULR83J trace and publish follow-up

The user supplied a further FR24 example at about 16:01 UTC on 1 December. The [ULR83J receipt](audits/2026-12-01-ulr83j-trace.json) identifies G-CGYW / 406683 / S92. FR24 displayed changing coordinates labelled terrestrial ADS-B; its last receiver timestamp was not verified. No corresponding position was supplied by the current regional buffer or targeted public-feed checks. The airframe is inside the North Sea circle and passes the client filter in an offline check. TheAirTraffic and ADS-B Exchange public maps also showed metadata without a position. This gap remains upstream; do not tell the user it is fixed or identify an unverified FR24 receiver.

At 16:12 UTC the Pi collector was enabled, active and uploading successfully. Temporary setup SSH authorisation was then removed, and a key-only retry was denied. Normal public relay queries work from the PC using an honest ChopperCheck User-Agent; future read-only traces need not require another Pi login. Both new sources continued reporting healthy ages after cleanup.

The later Pages publish for receipt/metadata commit `02fb583` failed artifact lookup twice despite successful builds/uploads. The [readiness repair](audits/2026-12-01-pages-artifact-readiness.md) waits for the exact artifact in the same runtime index used by deploy-pages. The earlier app/relay release remained live; check this repair’s PR for its actual publish result.

## ADSB IQ access setup

The user next requested ADSB IQ setup and explicitly approved a website-use
permission email. Its [access report](audits/2026-12-01-adsbiq-access.md) records
the enabled Pi contribution, private registration/API credentials and verified
authenticated heartbeats. Contributor API access now works. The setup uses a
separate unprivileged readsb network process; existing feeds remain active.
Precise antenna coordinates were not shared and ADSB IQ MLAT was not enabled.
The provider's redistribution restriction needs clarification before regional
positions are added to ChopperCheck's public buffer. The approved email was
sent; no public ADSB IQ collector/source was deployed. Two bounded evaluation
samples do not demonstrate extra offshore helicopters or resolve FR24 parity.

## Planned adsb.lol feeder upgrade

On 1 December the user reported that adsb.lol requires two weeks of recognised
feeding before granting the higher API allowance, and asked to defer that
setup for two weeks. Review on **15 December 2026**, checking the provider's
recorded station age and actual key entitlement first; the local service's
uptime alone does not establish eligibility. The Pi already has an adsb.lol
contribution configured. No upgrade, faster polling or automatic follow-up was
enabled by this note. AeroDataBox contribution setup subsequently completed.

## AeroDataBox free-only contribution

The user authorised AeroDataBox and explicitly required zero spending. After
the user completed account registration, its billing page was verified as
**No active subscription**; the free feeder-credit option was present. The
dedicated Pi contribution is installed, enabled and connected alongside the
existing services. The [access report](audits/2026-12-01-aerodatabox-access.md)
separates this from station recognition, claiming, earned-credit conversion
and actual position availability. The first assignment attempt was too early
for the provider to find the new UUID; the page permits up to 15 minutes. See
the release PR for subsequent claim and temporary SSH cleanup evidence.
There is no public AeroDataBox collector/source, paid subscription, payment
setup or verified offshore-coverage improvement. The API supports optional
targeted-flight locations, not a documented whole-region aircraft endpoint.

PR #36's release follow-up confirms that the receiver was successfully claimed
and shown Feeding, with 25 received positions at the later check and zero
convertible credits. The actual conversion dialog required 100 credits (the
published guide said 500); no earning rate is established. Temporary SSH access
was removed and key-only denial verified. No paid plan or API query was enabled.

## adsb.fi feeder snapshot

The user next authorised the existing free adsb.fi feeder entitlement for the
shared Pi collector. The [integration report](audits/2026-12-01-adsbfi-snapshot.md)
records its 30-second durable budget, regional reduction, original position
timestamps and shared-source merge. [PR #37](https://github.com/onemadpunk/choppercheck/pull/37)
merged as `d3b9c66`; CI, relay and Pages deployments succeeded. The Pi collector
is installed, enabled and uploading successfully; all four regional buffers
include adsb.fi alongside the existing sources. The actual Crew/Flights view
displayed HKS403 / LN-OQU / S92 with a 33-second-old adsb.fi report. The earlier
UKP028 relay-only example also appeared through browser airplanes.live, so it
does not establish a new aircraft versus the full browser pool. The
[release receipt](audits/2026-12-01-adsbfi-release.json) records checks, source
health and limits. No FR24 parity or broad offshore improvement is established.
One temporary setup SSH key line was removed at 22:36 UTC and a subsequent
key-only connection was rejected. Other feeds and their credentials remain in
place; this uses existing free feeder access, without payments or subscription.

The user requested a morning comparison on 2 December. Three matched samples
at 08:06–08:09 UTC, including direct browser airplanes.live, contained 18–19
fresh helicopters with or without adsb.fi: zero added helicopters and zero
fresher helicopter positions. Active Bristow, CHC, OHS and NHV examples were
present. One adsb.fi sample was entirely beyond the 45-second live cutoff;
its other fresh reports overlapped existing sources. The
[morning comparison](audits/2026-12-02-adsbfi-daytime.md) and JSON receipt
preserve the limits and actual UI check. No live configuration was changed;
the source remains a free additional path, without demonstrated incremental
offshore coverage in this short window. No simultaneous FR24 gap was measured.

An offline fallback comparison of the same data, excluding airplanes.live,
showed adsb.fi restoring two helicopters in one sample and three in another,
including HKS251 and NOR781 (S-92s). Their reports were 34–42 seconds old. This
demonstrates some shared-buffer backup value when the direct browser source is
unavailable; all actual direct requests succeeded, so no outage was observed.
It does not change the zero-addition result for the fully working pool.

The subsequent [direct FR24 comparison](audits/2026-12-02-fr24-comparison.md)
matched NOR940 and HKS36H, and documented ULR91X's displayed low-altitude
offshore segment absent from all current inputs. ULR91X later showed zero
altitude/speed on FR24. NHZ680 was explicitly satellite-labelled on FR24 but
then became untracked there, so it is not a stable simultaneous gap. Do not
convert these selected examples into a coverage percentage. The supplied
Choppers App saved page contains ground markers (including ULR91X), and its
frontend supports flagged estimates up to 11 minutes / position retention up
to 12 minutes; this does not prove its backend has better fresh coverage.
The receipt preserves timestamps and limitations. No live service changed.

The user then clarified that ground helicopters are useful crew-change cues,
including preparing to return home. The [ground report change](audits/2026-12-02-ground-reports.md)
preserves explicit provider ground status, pools by latest observation, and
shows separate fixed ground cards/markers in Flights, Pro and the map.
After 45 seconds the label becomes last reported on ground, current status
unknown; reports expire after ten minutes. They do not enter airborne alerts,
ETAs, prediction or turnback updates. A newer departure removes the ground
report. Software checks are passing; check the release follow-up before
claiming this feature is published. No missing provider position is invented.
The user explicitly clarified that ground status is general crew context, not
rig-specific information without an actual flight-to-rig match. Ground reports
are therefore excluded from the Today rig summary; no flight assignment or
readiness is inferred from ground status, location or low speed.

PR #38 merged as `24d7344`; CI and Pages publication succeeded. The
[release receipt](audits/2026-12-02-ground-reports-release.json) records the
actual browser loading `index-FVMkcyvP.js`, a retained HKS36H ground report,
fresh HLE60 ground status and fixed map labels. Ground sections were absent
from the Today rig summary, and generic context/unknown-assignment copy was
visible. Glen Lyon was restored as the reference. No Pi, relay, subscription
or polling-budget changes were needed. The earlier missing-source problem is
not resolved by this display change.

## Airport and operator movement boards, 2 December 2026

The user authorised importing published Sumburgh airport movements and improving
Aberdeen operator information. The [board report](audits/2026-12-02-airport-boards.md)
records source checks, scope and release verification. Sumburgh arrivals and
departures are separate dated movements; Bristow/OHS imports remain separate
from them. NHV Aberdeen's public current-day endpoint was verified returning
an empty array; populated ETD/ETA parsing uses the official frontend contract
and strict tests, not a populated live observation. CHC's official page timed
out and remains an explicit external fallback. Current-only sources never
populate another date, and On Time does not become an actual departure/landing.
The same searchable boards are available from Crew and Pro flight panels,
with the existing shared cache. No aircraft/rig match or reception improvement
is inferred, and no paid service or Pi change is involved. Check the report
for actual publication status rather than treating this note as a release.

PR #39 merged as `fe9d6c7`; the live current-day collector rejection required
the follow-up PR #40 (`fa9de14`). Its checks and final Pages/relay workflows
passed. Actual live requests now return Sumburgh movements and the existing
Bristow/OHS boards; NHV Aberdeen remains empty and CHC an external fallback.
The browser displayed the Glen Lyon BHL60A published departure at 12:45 and
Sumburgh arrival at 14:25, and the different Bristow report stayed separate.
Crew and Pro boards were verified. See the
[receipt](audits/2026-12-02-airport-boards-release.json) for exact code/workflow
versions and the unresolved cause of the initial production rejection.

The missing-position investigation remains open. Keep the earlier daytime
ULR91X evidence; the user explicitly noted that evening offshore traffic is
quieter and should not be asked to reproduce that comparison at night. A
single 17:32 UTC anonymous AvioADSB 100 NM Shetland query returned zero records,
so it demonstrated no additional helicopters and says nothing conclusive
about daytime coverage. No new feeder/account/payment/integration was added,
and no future monitoring or reminder was scheduled.

The user then requested genuinely additional sources. The
[additional-source research](audits/2026-12-02-additional-position-sources.md)
records Bristow's confirmed client satellite tracking (no public/free sharing
permission established), Airframes datalink positions (not ADS-B; relevant
helicopter reports and public-buffer rights unverified), and SafeSky's mixed
network (written agreement and storage/combination restrictions). Avinor's
official free XML feed returned HKS helicopter movements for Stavanger and
Bergen, but no coordinates; it is a Norwegian board opportunity, not a track
fix. Offshore Data Atlas explicitly attributes its positions to adsb.lol and
is not an independent new network. No new service was integrated or paid for,
and the recorded missing-position gap remains open.

## OpenSky permission conflict, 2 December 2026

The user supplied a later reply on ticket 838173 which declines no-cost public
website use and proposes a paid licence. This contradicts the earlier automatic
acknowledgement granting implicit permission to qualifying non-commercial
feeders. The user continues to require zero cost. Do not accept a licence,
follow a payment checkout, or treat this as authorisation to spend money.

[Current published terms](https://opensky-network.org/about/terms-of-use)
require an agreement for operational REST integration even by non-profit
entities; that confirms the agreement requirement, not the quoted price or
the pasted email's authenticity. The pasted text alone lacks full sender
headers. Free feeder API credits are not proof of public-display permission.
Reconcile the earlier feeder exception with the specific later response before
again describing the public integration as confirmed free/authorised.

A read-only production health check at **18:58:18 UTC** still showed OpenSky
`status: ok`, collection age about 62 seconds, 732 regional aircraft and 6,128
remaining credits. Those are aggregate aircraft, not helicopter or unique
coverage counts. OpenSky has **not been paused** by this check; neither the Pi
nor production code was changed. A proposed restriction should affect OpenSky
API collection/public display alone, preserving the other pooled sources and
the separate receiver contribution unless the user directs otherwise. No paid
plan was accepted and no reply was sent during this review.

The user subsequently rejected paid OpenSky access and authorised its removal.
The [removal report](audits/2026-12-02-opensky-removal.md) records the new collector,
legacy upload filtering, stored-batch purging and release status. The Pi's new
collector was installed and verified uploading only ADSBHub/adsb.fi; the separate
OpenSky contribution and other feeds remain active. The earlier active-input
observation is historical. Check the report's release follow-up for public relay
and notice deployment before declaring the removal complete.

PR #41 is now merged as `7ef71e7`; Checks and automatic Pages/relay deployments
passed. The [21:03 UTC receipt](audits/2026-12-02-opensky-removal-release.json)
confirms OpenSky disabled/absent from the public relay, healthy ADSBHub/adsb.fi,
a usable North Sea response, and the corrected public notice. This supersedes
the pending-publication wording above. The separate outward OpenSky receiver
contribution remains active, and temporary Pi setup access was revoked and
verified denied. No paid agreement was accepted or provider message sent.

The user then identified FR24 contributor perks as a useful manual-comparison
tool. Its current offer is a free Contributor plan while feeding (renamed from
the former feeder/Business-labelled benefit), with history/playback and other
premium tools; it explicitly excludes API access. The
[updated research](audits/2026-12-02-additional-position-sources.md)
records activation/cost boundaries and corrects the overstated Bristow lead.
No FR24 account/feeder setup or coordinate sharing was performed. The remaining
missing-position gap is still open; do not equate comparison access with a new
public website data source.

## FR24 contribution and account perks, 2 December 2026

The user requested installation and approved the chosen Gmail account and the
Pi's configured antenna location for FR24 registration. The
[setup report](audits/2026-12-02-fr24-contributor-setup.md) records the official
standalone ARM64 binary, network-only user service, disabled FR24 MLAT/duplicate
outputs, ingestion checks and management-interface limitation. FR24 showed the
receiver **Online** and the authenticated Gmail account **Contributor**, with
billing linked to the feed and **No transactions to show**. Google sign-in
completed without a new FR24 password or paid trial.

Existing decoder/collector process identities were unchanged and the other
feeds remained active. OpenSky stayed disabled in website uploads. This adds
manual FR24 comparison/history benefits, not API access, redistribution rights
or measured additional ChopperCheck helicopter coverage. Temporary Pi access
revocation is recorded in the setup report's final follow-up.
