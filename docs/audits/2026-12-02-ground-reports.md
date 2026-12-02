# Ground helicopter reports for crew changes

The user wants ground helicopter reports as general context for crew changes.
They explicitly clarified that this is not rig-summary information without an
actual flight-to-rig match: a ground helicopter could be preparing another
flight or undergoing technical work. Baseline: `c12db59`.

## Implementation

The relay and Pi already preserve explicit ground status; the browser's
classifier previously discarded every `alt_baro: 'ground'` aircraft. It now
preserves that provider state. Zero numeric altitude/speed and proximity alone
do not create ground status, a rig landing or a destination.

Pool states by their original position timestamp before separating them.
Ground wins an exact timestamp tie; an older airborne fix cannot replace a
newer ground observation. A newer airborne report supersedes the ground report.
Ground helicopters appear in separate report cards in
Crew/Flights and the Pro flight panel, and as fixed map markers. Existing proximity,
operator and search controls apply. Cards show callsign, registration/type,
source, distance, age and expandable original coordinates/time.

Ground reports remain in page memory for at most ten minutes. Up to 45 seconds,
they say Reported on ground; beyond that they say Last reported on ground and
Current status unknown. Amber fresh markers become fixed grey/dashed retained
markers; their observation time and coordinates never advance. They are explicitly excluded from the Today rig summary; no departure,
readiness or rig assignment is inferred. Ground reports
have no airborne selection, prediction, ETA, approach-alert or turnback-update
path. Ground vehicles and towers remain excluded. Airborne totals and ground
report totals are labelled separately.

This changes the display of ground data actually supplied by the networks.
It does not manufacture the ULR91X position absent during the earlier FR24
comparison, infer a particular deck landing or change provider coverage/budgets.
No competitor source code or FR24 data is used in the implementation.

## Verification

TypeScript, lint and all 129 normal tests passed. New cases cover explicit
versus inferred ground status, fixed position/age, no ground prediction or
turnback, newer-ground/older-air conflicts, equal-time ties, departure
transitions, expiry and cross-provider metadata pooling. Local synthetic
phone/desktop Crew smoke checks confirm absence from Today and ground cards in Flights,
older report labels/details and map markers visible without enabling the
other last-seen layer. These checks exercise software, not operational landing
or crew-preparation decisions.

Final current-build phone/desktop Crew checks passed (ten checks per screen),
including the explicit absence of ground reports from the Today rig summary,
plus label/search/detail and map behaviour. Local screenshots were inspected
for phone layout; no horizontal overflow occurred. Normal phone/desktop smoke
checks also passed on the final build.

A bounded 09:06:58 UTC North Sea probe contained actual OpenSky ground reports
for NHZ735 / G-NHVU / EC75 and HKS36J / G-EMEK / EC75, approximately 300 and
249 seconds old respectively. The new classifier retains these as last ground
observations, not current ground status. This input check does not establish
publication or a confirmed upcoming crew-change flight.

## Release

[PR #38](https://github.com/onemadpunk/choppercheck/pull/38) merged as `24d7344`.
GitHub Checks `46848549683` and Pages publication `46849028551` succeeded. The
09:18 UTC HTTP canary and actual browser loaded `index-FVMkcyvP.js`; the updated
public data notice was also present. The
[release receipt](2026-12-02-ground-reports-release.json) records validation
and live observations.

The actual Crew/Flights view displayed HKS36H / G-EMEH as last reported on
ground, with its original 09:14:57 UTC position and current status unknown.
General loaded coverage also displayed a fresh HLE60 / G-KSSC ground report
from FlyItaly and a retained HLE98 / G-YORX report. Fixed ground labels were
observed in Pro/map. The Today rig summary contained zero ground-report
sections; general-context copy explicitly left flight and rig assignment
unconfirmed. The Glen Lyon reference was restored after map verification.
These are separate UI observations, not one synchronised network sample.

No Pi access, relay redeploy, new subscription or request-budget change was
needed. Ground history remains page-local and expires after ten minutes.
Future flight-to-rig matching must validate current identity and a published
assignment; proximity or remembered callsign metadata alone is insufficient.
