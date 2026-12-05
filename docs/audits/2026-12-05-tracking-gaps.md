# Tracking gap display and daytime coverage — 5 December 2026

First requested slice: a bounded daytime comparison, separate short-gap
movement and clearer tracking/check labels. Journey consolidation, broader
polish, selective quota policy and full factual review remain separate work.

## Daytime comparison

The [receipt](2026-12-05-daytime-coverage.json) records three paired North Sea
and central-Norway relay/direct Airplanes.live samples at 13:48:31, 13:49:03
and 13:49:34 UTC. All six relay and six direct calls returned 200. Partial
reception and unavailable sources still limit what this establishes.

The final North Sea sample had three fresh airborne helicopters and one fresh
ground report. Radixwave alone supplied HKS343 / LN-OQN / S92 airborne
(25-second report age) and BHL45D / G-CLGF / S92 explicitly on the ground
(26 seconds). Other checked inputs, including direct Airplanes.live, lacked
those records. BHL45C and TRITON02 had overlapping coverage. Earlier samples
had two airborne helicopters and no ground helicopters. Norway had no fresh
identified helicopters in the samples; this cannot establish none were flying.
This is not an FR24 comparison or full-coverage claim.

Actual FlyItaly headers reported feeder, 300 requests/minute, 10,000,000
monthly units and 14,167 used units. Radixwave's 23,994 ceiling and Free
guard remained active, with 546 reservations at the final check. No keys,
private receiver details or raw setup logs are included.

`audit-helicopter-coverage.ts` permits 1–3 samples, 30–60 seconds apart,
with at least 1.1 seconds between direct requests. Regional relay/direct pairs
are queried together; existing evidence cannot be overwritten. It does not
simulate viewers or automate FR24. Identity can come from a different feed
than the freshest position. Original times and source contributions remain.

## Movement and labels

`helicopterMotion.ts` returns display geometry, never an AircraftTarget.
Eligible reports over ten seconds and no more than 120 seconds old receive
a faded amber EST marker, callsign/age, fixed last received point and dashed
link. Opacity decreases with age; no confidence percentage or calibrated
accuracy circle is claimed. The estimate uses reported groundspeed/track on
a sphere, or an already-qualified selected published-route estimate. It never
renews time, source, trail, live count, alerts, turnbacks or ETA inputs.

Guards require rotary identity and reported finite speed/track/altitude,
speed 40–190 kt, altitude at least 500 ft, no turnback, no reported bank over
10 degrees or vertical rate over 700 ft/min in magnitude. Recent measurable
trail bends above 20 degrees or disagreement above 25 degrees with reported
track block extension. Start, end and path must remain over three NM from
known landing sites; stale mobile-site positions are excluded. These are
conservative display thresholds, not operating limits or validated accuracy
bounds. Turns during an unseen interval cannot be detected.

Estimates stop at two minutes or when guards fail. The 45-second live cutoff
and ten-minute fixed retention remain. Existing filters apply to overlays.
A remembered Estimates switch hides longer motion/route estimates, retaining
route guides and existing short smoothing. Selection retains original data;
only map centring may use display geometry. Markers update in place for taps,
retain attribution and fit above the mobile details sheet. QA uses isolated
profiles and preserves the user's existing layout/weather preferences.

Labels distinguish fresh, estimated, last-seen and ground states. Old
telemetry retains its age; stale distance is labelled as being from the report,
and approximate transit time is hidden after 45 seconds. Ground status does
not establish a rig assignment or passenger collection.

`offshoreCheck` in normal regional replies exposes only shared-slot state,
deadline, target interval, active-area count and metadata time. This reads
existing coordinator state without reserving requests. Crew positions, Pro
flight board and details use these replies without polling health/providers.
A shared due time is not a promise for a particular area or aircraft. Keys,
unit ledger and raw policy data remain private. Existing cap, pacing, expiry,
leases and idle-demand rules are unchanged.

## Verification and release

Typecheck, hook-order lint and 209 tests passed. New tests cover original
coordinates/time, non-compounding geometry, strict expiry/fading, unknown
telemetry, ground/fixed-wing/low/slow flight, turns, landing-path guards and
public cadence without quota spending, plus selected-route observation and
movement bounds. Existing timestamp, alert, pooling,
quota and hidden-page tests pass. Build and Worker dry-run passed with the
existing Vite config/bundle warnings. Tracking smoke passed ten checks each
at 390px, 320px and desktop; Crew, weather and aircraft browser checks passed.
Normal phone/desktop smoke also passed. Released in
[PR #53](https://github.com/onemadpunk/choppercheck/pull/53), merge
`068aee49bb66a0a89da47237e9378ae7d0694e4b`.
[CI](https://github.com/onemadpunk/choppercheck/actions/runs/47529517556),
[Pages](https://github.com/onemadpunk/choppercheck/actions/runs/47529898963)
and [Worker](https://github.com/onemadpunk/choppercheck/actions/runs/47529898942)
all completed successfully.

The [release receipt](2026-12-05-tracking-release.json) records bounded
post-release HTTP checks and isolated phone browsing. At 14:24–14:25 UTC,
public assets were `index-DoqAhoub.js` and `index-BT0WFdWX.css`, containing
the new overlay/status code. Both actual region replies exposed the new
shared-check fields. Fresh and aged source rows remained distinct. Storage
was available, the cap remained 23,994 and the trial still ended on 1 January.

The isolated public-site phone view selected HKS18F / G-EMEF from a real
Radixwave report aged 24–25 seconds, showed Estimated movement with the real
report age and the visible EST marker, and rendered the shared-check status.
No page errors occurred. The user browser/profile was not used, and no
provider keys were exposed. This verifies publication and visible behaviour;
it does not validate the estimate against the aircraft's true later position.
