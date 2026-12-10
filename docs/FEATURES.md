# Feature status

10 December navigation/map work is live in PR #59 (`4303d7d`):
[report](audits/2026-12-10-navigation-flight-map.md), [navigation plan](NAVIGATION.md).
It unifies the header/logo/navigation, adds persisted flights-only marker
visibility and publishes valid aircraft replies before all sources finish.
Provider coverage, polling/quota policy and weather formulas are unchanged.
CI, Pages and disposable public phone/desktop navigation, marker and week-view
checks passed; see the [dated receipt](audits/2026-12-10-navigation-flight-map-release.json).

Phone map follow-up after PR #57: [scope and checks](audits/2026-12-06-phone-map-followup.md).
The user's screenshot showed the new layout but insufficient improvement.
That follow-up is live in PR #58 (`93121de`); see its
[6 December receipt](audits/2026-12-06-phone-map-followup-release.json). It
did not change weather or flight data.

6 December calculation/phone-layout repair: [scope and evidence](audits/2026-12-06-weather-math-phone-map.md).
Circular wind interpolation, incomplete-day CAUTION and swell encounter
geometry are live in PR #57 (`eaacb88`). Phone controls
are paired and installation choices stay directly visible. This adds no
aircraft coverage and does not establish operational validation of estimates.
All 220 tests, normal smokes, CI and Pages passed; the isolated 16:26 UTC public
short-phone check verified complete visible weeks and usable map controls.
See the [receipt](audits/2026-12-06-weather-math-phone-map-release.json).

Direct seven-day weather access correction live in PR #56, `c78e755`:
[user feedback and checks](audits/2026-12-05-direct-weather.md).
The user found that preserved features had become harder to reach. The repair
puts the week first, exposes all seven phone day cards and explicit shortcuts,
restores desktop quick location selection and checks the actual click paths.
This changes access/presentation only. All 217 tests, eight access cases,
existing browser checks, CI and Pages passed. At 00:02 UTC on 6 December an
isolated live phone check opened all seven Glen Lyon day cards immediately
in Pro and Crew and verified direct return after deep scrolling. See the
[receipt](audits/2026-12-06-direct-weather-release.json); forecast accuracy and
the remaining factual-review items are separate from this access verification.

Pro flight-panel/header polish live in PR #55, `e5f051c`:
[5 December panel report](audits/2026-12-05-flight-panels.md).
Tools groups existing secondary actions; aircraft/operator selectors, clear
filter results and keyboard report buttons improve the narrow flight panel.
Existing weather and data semantics are unchanged. Verification and release
state are recorded in the report; this adds no aircraft coverage. All 217 tests,
five-size panel checks, existing browser smokes, CI and Pages passed. An isolated
23:09 UTC public phone check verified Tools, filtering/reset and keyboard
aircraft-report access without changing the user's browser. See the
[receipt](audits/2026-12-05-flight-panels-release.json).

Journey consolidation live in PR #54, `078b130`:
[5 December journey report](audits/2026-12-05-journey-view.md).
The optional Crew/Pro My journey tab saves published flights and manual
connections on this browser. Ordered legs, current dated callsign associations,
source/status freshness and ground context are separate from confirmed flown
legs or through connections. It adds no aircraft coverage or paid service.
All 217 tests, local browser checks, CI and Pages passed. A 21:37–21:39 UTC
isolated live phone check confirmed the deployed bundle, Crew/Pro tabs,
resource links and manual-connection persistence/removal. The night boards
were empty; populated published-leg associations remain synthetic checks.
See the [receipt](audits/2026-12-05-journey-release.json).

Tracking-gap display live in PR #53, `068aee4`:
[5 December report](audits/2026-12-05-tracking-gaps.md).
Separate, guarded estimates cover up to two minutes without changing live
observations, counts or alerts. Report states and shared-check deadlines
are clearer. The daytime comparison found one extra airborne helicopter
and one ground report in Radixwave; an empty Norway sample does not prove
absence. All 209 tests, browser checks, CI and both deployments passed.
Public assets and check metadata were verified. An isolated live phone
browser displayed HKS18F's age, estimated-movement state and EST marker;
this does not validate prediction accuracy or all-FR24 coverage.

Night coverage scout live in PR #52, `792753b`:
[4 December implementation / 5 December release](audits/2026-12-04-night-coverage-scout.md).
One globally shared night scout per minute is a surplus-funded target, roughly
two minutes per area when both are active. Browser comparisons include direct
Airplanes.live; validated extra airborne Radixwave reports enable faster
follow-up. Incomplete inputs cannot establish universal absence. This does
not create receiver coverage, automate FR24 or keep old positions live.
All 202 tests, CI and both deployments passed. Live canaries confirmed global
minute rotation and published browser comparison code. No additional airborne
helicopter appeared in this night sample; follow-up remains a synthetic test
result rather than proof of any particular missing flight's reception.

Aircraft identity/photo improvement live in PR #51, `e11350e`:
[shared reference snapshot and lookup repair](audits/2026-12-04-aircraft-directory.md).
Checked G-XSAS registration/model/operator fill missing identity; dated
Mictronics references cover other known aircraft. Registration-photo fallback
uses resolved metadata and missing/broken photos have explicit labels. This
does not add flight positions or a confirmed G-XSAS photograph. All 191 tests,
phone/desktop checks, CI and Pages passed. The public app, generated directory
and attribution files were verified by HTTP.

Ireland weather extension live in PR #50, `ba36c6b`:
[48-point background grid](audits/2026-12-04-ireland-weather.md).
Southern rows include Ireland's Atlantic coast without increasing the point
count; all 180 tests, phone/desktop checks, CI and Pages passed. Public assets
and the new grid were verified by HTTP. The report records the spacing
tradeoff and existing quota limitations.

Weather-event separation live in PR #49, `aea90ff`:
[4 December colour correction](audits/2026-12-04-weather-events.md).
Forecast event types have separate colours/labels and reported lightning
remains a separate layer. The linked report records release status, the
fixed background-grid coverage and the budget work needed before adding points.

Interface tidy-up live: [4 December map filters](audits/2026-12-04-map-filters-and-polish.md),
PR #48, `52896ce`; CI and Pages publication passed.
The first slice adds remembered Favourites / All / multiple Companies for
map installations, spaced location labels and shared Crew navigation.
Existing weather, aircraft and detailed features remain available. The public
browser verified the controls, remembered company choices and full weather
access. The linked report records release evidence and remaining scope.

Live refresh fix: [4 December missing-flight diagnosis](audits/2026-12-04-refresh-gaps.md),
PR #47, `5b4073a`; both deployments succeeded. Ten-second daytime reservations
can use accumulated unused monthly quota, with the same hard cap and
45-second live cutoff. Timed checks found fresh HKS18F, NHZ631 and multiple
Norwegian helicopters. The actual later browser list showed fresh NHZ631,
NOR782, NOR594 and HKS434. The earlier satellite-only inference for NHZ631
was too strong; Radixwave later supplied it. Coverage can still vary and
normal pacing resumes when accumulated surplus runs low.

Released on 3 December: [offshore monthly budget and current-board matching](audits/2026-12-03-offshore-budget-board-matching.md), PR #42, merge `eff5462`; deployments and live bundle verified at 21:07 UTC. Current flight-board matches can supply published route context on live, last-seen and ground report details. Multi-stop or conflicting routes do not select a leg. A user-known published destination can enable a separate, explicitly estimated gap marker for reports 45–120 seconds old; it does not change live counts, measured trails or alerts. No match is fabricated.

Radixwave is live through the signed Pi collector as of 4 December, with the same global offshore budget and expiry. A 10:25:56 UTC production comparison found seven fresh helicopters absent from the checked existing pool: two airborne and five on the ground. Direct Airplanes.live was included and valid. Fresh Radixwave reports also appeared in the actual Crew flight list. See the [release receipt](audits/2026-12-04-radixwave-pi-release.json) and [transport report](audits/2026-12-04-radixwave-pi-transport.md). This is bounded additional coverage, not FR24 parity. The account remains Free with no billed overage; provider provenance/public-buffer clarification is still pending.

As of 30 November 2026, main `e79221d`. **Implemented** means a code path exists. **Verified live** means the dated audit observed it, within the stated limits. It does not certify completeness, forecast accuracy or operational suitability.

| Feature | Implementation / verification | Limits or next verification |
| --- | --- | --- |
| Asset directory | 168 registry entries; unique IDs verified. 94 fixed platforms, 15 FPSOs, 8 semi-subs, 5 jack-ups, 6 shore heliports, 15 SAR-base/spot entries, 21 UK airports, 2 hospital helipads and 2 Norwegian hubs | Names, operators, active status, deck details and static coordinates were not independently revalidated |
| Mobile rig directory | 11 entries flagged mobile with MMSIs | Registry identifiers were not individually verified against vessel registries |
| Default Simple view | Rendered on phone/desktop; shared Glen Lyon link selected the correct registry entry | First-visit baseline still defaults to Glen Lyon and preset favourites; #27 proposes changing this |
| New Today screen | `?new=1` preview rendered; navigation to map/weather worked | It remains a remembered preview option, not the universal default |
| Aircraft map / board | Live aircraft appeared; no uncaught JS errors or page-width overflow in tested views | The user connection was the home network; not an offshore/mobile carrier coverage test |
| Multi-network pooling | Worker/browser merge logic tested; live FlyItalyADSB + adsb.lol pooling observed, plus browser airplanes.live | Availability fluctuated; relay adsb.fi/airplanes.live returned 403; adsb.lol had 429 periods |
| Five-second aircraft buffer | Warm-cache reuse verified locally | 100 concurrent mocked cold misses produced 100 FlyItaly calls; no global per-key bound |
| Helicopter/operator/SAR identification | Existing unit checks pass; live OHS/ULR identification observed | Metadata/callsigns can be absent or ambiguous; a SAR label does not confirm a task |
| Proximity rings / approach alerts | Map rings rendered; logic uses observed crossings | Notification delivery/audio and actual inbound destination were not verified. Browser/page must be running |
| Position prediction and expiry | Tests pass: 10-second bounded prediction, 45-second position expiry | Receiver coverage is not extended by prediction |
| Turnbacks | Existing track-pattern tests pass | 10 NM minimum excursion; observed while page runs; reason and actual landing are not known |
| Aircraft inspector/photos | Code exists; identity preservation tests pass | Aircraft tapping, current photo-provider response and every telemetry field were not exercised in this audit |
| UKMO default | `weatherModelId` starts as `ukmo_seamless`; yellow UKMO UKV selector matches it | One selection combines UKV and global data; it does not mean seven days of UKV everywhere |
| Five-model 7-day forecasts | Fetching, field gap handling, consensus and estimates are implemented and unit-tested | **Live atmospheric forecasts failed in all three fresh browser cases**: relay 503, direct fallback 429 |
| Marine forecast | 168 non-null wave heights/periods returned for Glen Lyon | This is model data, not a vessel measurement |
| METAR/TAF | Sumburgh METAR and TAF were returned | Offshore destinations can lack their own reports; nearby/shore reports are not measured at the rig |
| Buoy/platform observations | 24 recent stations returned; 12 had waves, 19 wind at the HTTP sample | Count and available fields vary; location/age must be checked |
| Deck wind/motion and daylight | Calculations/unit checks pass; Pro display and rings rendered | Weather unavailable prevented live forecast validation. Estimated motion is not a live HMS feed |
| Local deck restrictions | Combined wind+ceiling edit and reset worked | **Ceiling-, pitch/roll-, inclination- and SHR-only edits were discarded in the live UI** |
| Shareable restrictions | URL loading/export code exists | URL-only loading bypasses the failing edit guard; full round-trip sharing not exercised |
| Lightning/route/detours | Calculation/parser tests pass | Full live forecast, live strike WebSocket and detour-map behaviour not verified |
| Rain overlay | Implementation exists | Current live radar frames/animation not independently tested |
| Live rig AIS | Credentials configured; endpoint returned 1 fix for 11 requested MMSIs | Remaining rigs were not verified. Fix age enforcement and offline AIS persistence are missing |
| Nearby vessels | Configured endpoint responded; Glen Lyon sample had no vessels | Empty result does not prove no vessels nearby; scans, failure visibility and role inference need review |
| SAR planner | Distances/transit, transfer assessment, lunar information and missing-data calculations tested | Cruise/type/base assumptions need review; #27 remains unmerged. Fuel/Bingo/loiter is not implemented |
| Crew-change schedule board | Observed-aircraft list and links to operator boards exist | No imported schedule, confirmed rig destination or automatic schedule-to-aircraft matching |
| Share text | Implementation exists | Clipboard/native sharing was not end-to-end tested; no messages sent |
| PNG weather card | Implementation exists | Export was disabled without loaded day summaries; production export remains unverified |
| PWA | Manifest returned and service worker registered; short offline shell reload rendered with `navigator.onLine === false` | Native iOS/Android installation, full offline basemap and previously loaded seven-day forecast replay were not tested |

## UKMO naming and range

For later changes to the baseline feature table, read the [pooling repair](audits/2026-11-30-pooling-fix.md), [factual review](audits/2026-11-30-factual-review.md) and [Glen Lyon SAR correction](fixes/2026-11-30-sar-reference.md). The latter removes the unsupported transfer assessment from the SAR reference entirely, including winching and rescue-approach suggestions. They record implemented fixes separately from live verification and the remaining accuracy gaps.

The selected API model is **`ukmo_seamless`**, not a separate seven-day UKV-only feed. [Open-Meteo documents](https://open-meteo.com/en/docs/ukmo-api) UKV at 2 km for two days over its UK/Ireland domain and the Met Office global model at roughly 10 km for seven days. The Met Office's native UKV modelling resolution and the published/regridded API product are different descriptions; avoid presenting native 1.5 km as the delivered API grid.

The user's preference is to retain UKMO as the default and use other models for comparison. Higher local detail is useful, but no audit evidence establishes that one model is always more accurate at every offshore location, variable or lead time. Site labels should clarify the combined product when showing longer-range/global output.

## Subsequent crew-dashboard implementation

The table above is the preserved `e79221d` baseline. The [crew-dashboard report](audits/2026-11-30-crew-dashboard.md) records subsequent changes and release evidence:

- Crew view: Today/Flights/Map/Rigs navigation, responsive cards, explicit weather loading/unavailable states and existing Pro access. Opt in with Crew view or `?new=1`.
- Bristow/OHS public schedules: imported supported boards with source/time/status and separate scheduled/actual fields; CHC/NHV links only. No automatic radar match or confirmed rig destination.
- Aircraft: fresh live set at 45 seconds, separate ten-minute retained rotary reports, optional grey map layer and registration/callsign search. Original observation timestamps are preserved.
- Four shared query regions, adding central Norway including Heidrun/Norne geography; reception still depends on the sources.
- Global collector and quota-aware FlyItaly pacing; cache-before-cooldown weather fix; unnecessary crew-screen map weather calls skipped.
- Individual ceiling, pitch/roll, inclination and heave restriction edits now persist independently.
- Directory: 169 records after adding Cumbernauld; sourced Heidrun/Tern positions and Kirkwall/Cumbernauld airport details. This does not verify every other directory fact.
- Public metadata/data notice updated to the current app and pooling contract.

Passing software checks does not resolve the factual ledger's remaining operational limits, motion estimates, aircraft equipment, AIS freshness or weather-model labelling findings.

## Supplemental feeds, 1 December 2026

ADSBHub and adsb.fi enter the same shared buffer through signed Pi uploads, preserving original position dates and separate live/last-seen expiry. OpenSky was verified in the historical [release samples](audits/2026-12-01-supplemental-release.json), but its later licensing reply declined free public-website use. PR #41 removed its API collection and public input, including legacy/persisted batches; the [21:03 UTC production receipt](audits/2026-12-02-opensky-removal-release.json) confirms removal and healthy remaining supplemental sources. The separate outward OpenSky receiver contribution remains active. Neither the earlier integration nor its removal establishes FR24 parity or complete helicopter coverage.

The [adsb.fi feeder snapshot addition](audits/2026-12-01-adsbfi-snapshot.md) is
released through PR #37, with successful CI, relay and Pages publication. The
enabled Pi collector supplies all four regional buffers, and the actual
Crew/Flights view displayed HKS403 / LN-OQU / S92 using adsb.fi with a
33-second-old position. See the [release receipt](audits/2026-12-01-adsbfi-release.json).
The initial five rotary records were not verified as fresh or unique; the later
relay-only UKP028 example also appeared through browser airplanes.live. These
samples do not establish FR24 parity or broad offshore improvement. The existing
linked adsb.fi credit also covers this path.

The [2 December morning comparison](audits/2026-12-02-adsbfi-daytime.md) found
18–19 fresh helicopters in each of three four-region samples, including the
browser's direct source. Removing adsb.fi changed neither the helicopter count
nor freshest positions. It added zero unique/fresher helicopters in this short
active window; collection age also caused one sample to contribute no live
positions. The feed remains working, but incremental offshore coverage is not
demonstrated by these samples.

In the same data replayed without airplanes.live, adsb.fi restored two then
three helicopter reports, including HKS251 and NOR781 S-92s. These were 34–42
seconds old. This is a measured conditional fallback benefit; direct browser
requests actually succeeded, and the full pool gained no extra/fresher
helicopters in the paired samples.

## Ground helicopter reports, 2 December 2026

The user wants ground positions retained for crew-change progress. The
[implementation report](audits/2026-12-02-ground-reports.md) describes separate
ground cards and fixed map markers, explicit provider state, original ages,
ten-minute retention and latest-state transitions. Ground reports are excluded
from airborne alerts, prediction, ETAs and turnback updates. TypeScript, lint,
129 tests and synthetic phone/desktop Crew cases passed. PR #38's CI and Pages
publication succeeded, and the actual browser displayed retained HKS36H and
fresh HLE60 ground reports with the new labels. Ground sections were absent
from the rig summary. See the [release receipt](audits/2026-12-02-ground-reports-release.json).
Visibility depends on an actual provider report; flight/rig assignment remains
unconfirmed and ground history stays page-local for up to ten minutes.

## Published airport and operator boards, 2 December 2026

The [board report](audits/2026-12-02-airport-boards.md) covers the Sumburgh HIAL
movement import, NHV current-day Aberdeen adapter and searchable boards in
Crew and Pro. Existing Bristow/OHS imports remain separate sources. Airport
arrivals and departures have distinct scheduled and actual fields; On Time
is not an actual event. Wrong-day pages and changed schemas fail closed.
NHV's live response was empty; populated mapping is based on its official
frontend and synthetic tests. CHC remains an official link after its public
page timed out. The shared two-minute cache is reused; no paid services,
radar positions or automatic flight/rig matches are added. See the report
for actual release verification.

PRs #39/#40 are merged and published. The actual Crew and Pro browser views
displayed Sumburgh movements and Glen Lyon's published return; Aberdeen
Bristow/OHS imports worked. NHV's live response remained empty and CHC remains
an official-link fallback. The
[release receipt](audits/2026-12-02-airport-boards-release.json) records tests,
canaries, source counts and the initial live validation failure separately.
This is a flight-information improvement, not new measured position coverage.
