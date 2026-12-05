# Night coverage scout — 4 December 2026

The user requested a shared one-minute check to find flying helicopters that
the other feeds miss, then clarified that two active areas imply approximately
two minutes per area. This implements that target at night without changing
the existing daytime priority window or introducing FR24 automation.

## Behaviour

- With recent offshore-view demand and unused elapsed-month allocation,
  reserve one Radixwave regional request every 60 seconds globally. Query
  the oldest active area's snapshot; both rectangles share the same slots.
- Compare fresh airborne helicopter observations across the browser's loaded
  inputs, including direct Airplanes.live. If Radixwave supplies an extra
  report, the browser nominates its hex and region, without uploading any
  other provider's positions. The backend validates it against its own fresh
  Radixwave snapshot and available fresh core-feed duplicates.
- A validated comparison can enable ten-second global follow-up using the
  existing surplus gate (120 released unused units to start, 10 to continue).
  With two active areas, ten-second global slots normally mean about twenty
  seconds per area. Pi/provider latency is additional. No dedicated per-flight
  lookup or flight-path prediction is added.
- Comparisons expire after 45 seconds. Ground, unknown-altitude, stale,
  fixed-wing and invented candidates cannot enable follow-up. Provider
  failures or unavailable inputs are not proof of universal absence.
- If released surplus falls below ten units, restore weighted normal night
  pacing (600 seconds or longer). The one-minute rate is a target, not a
  constant monthly entitlement. Spending accumulated surplus tonight leaves
  less for later bursts; future days' allocation remains protected.
- Demand still expires after two minutes idle. No viewer means no continuing
  collection. Hidden-page aircraft polling/control nomination stops. The same
  durable budget and one-time Pi leases serve all visitors.

The independent monthly ceiling, provider reserve, Free/no-overage checks,
original observation times, 45-second live expiry and 1 January 2027 trial
end remain unchanged. No billing, credentials, Pi configuration or provider
permissions were changed. The previous public-buffer/provenance enquiry is
still pending; this change is not a new provider licensing grant.

## Implementation and safeguards

`RADIXWAVE_NIGHT_SCOUT=true` enables the night policy. The independent daytime
burst flag remains. Health adds `nightScout` with mode, target interval and
validated additional-report count; these diagnostics do not prove coverage.
The control endpoint has an origin allowlist, 4 KiB streamed body bound,
strict region/hex validation and no caching. Only identifiers already present
in the backend's own fresh Radixwave records are eligible. Hint writes combine
within ten seconds per area, and repeated requests cannot reserve jobs.
Anonymous hints are scheduling hints, not trusted aircraft data; the hard
cap/surplus policy still applies even to a deliberately repeated nomination.

Normal cadence deadlines can be reconsidered from the last reservation;
provider backoffs and failed/expired leases clear that marker and cannot be
shortened. The Worker/Pi protocol is unchanged. No giant union bounding box
or additional geographic query region is introduced. App navigation and saved
preferences are unchanged; no shared browser was used.

## Verification

Typecheck, hook-order lint and all **202 tests** passed. Eleven new tests cover
all-input comparison, control validation and browser nomination, global area
rotation, restart/concurrent-reader leasing, invalid/stale/ground candidates,
provider backoff/idle demand, and quota simulation across 28/29/31-day months
with continuous demand or prior idle days. Tests use synthetic data and mocked
collectors, not production/provider load tests. Existing paid-plan, exhausted
allowance, storage failure, trial expiry, timestamps and hidden-page tests pass.
Production build passed with the existing Vite config and bundle-size warnings.

Worker dry-run packaging passed. The normal phone/desktop built-app smoke
passed. Crew smoke initially collided with the other local preview server's
Vite process lock; the sequential rerun passed all 18 checks per viewport.
Released in [PR #52](https://github.com/onemadpunk/choppercheck/pull/52), merge
`792753b2a20b9146f39f0d6b62c6129b63cfec2d`.
[CI](https://github.com/onemadpunk/choppercheck/actions/runs/47441041649),
[Pages](https://github.com/onemadpunk/choppercheck/actions/runs/47463780012)
and [Worker](https://github.com/onemadpunk/choppercheck/actions/runs/47463779883)
all completed successfully.

Four bounded two-area HTTP canaries at 01:50–01:53 UTC on 5 December confirmed
the feature-specific health field, active Pi transport and storage, fresh
Free-policy verification, unchanged 23,994 ceiling and 1 January expiry.
Reservations advanced from 408 to 411. Accepted original snapshot times were
Norway 01:50:56, North Sea 01:51:57 and Norway 01:52:59 UTC: 61/62 seconds
between areas and 123 seconds between Norway observations. Original position
ages still exceeded the live cutoff between slots. A second-phase Norwegian
feed had a fresh position; later stale rows were correctly not counted as live.
The public site published `index-CKTfYadU.js`, `index-BRej0_d2.css` and the
new comparison endpoint code. The [receipt](2026-12-05-night-scout-release.json)
preserves the summaries. No concurrent/provider load tests or shared-browser
visits were used; diagnostics stop here and demand expires normally.

No additional airborne helicopter appeared in the sampled relay feeds.
Direct Airplanes.live was not independently probed by these HTTP canaries;
its participation in the browser comparison is established by code/tests,
not this live sample. Ten-second follow-up was not exercised by a live extra
helicopter. No new FR24 comparison or parity claim is made.
This is a scheduling improvement, not proof that Radixwave sees any particular
missing helicopter or that ChopperCheck now matches FR24.

## Follow-up movement question

The user asked whether slower reports could be bridged by predicting speed
and direction. Existing general smoothing stops at ten seconds; the separate
published-route guide estimates only for qualified 45–120-second gaps and
stops before the destination. A broader faded predicted marker retaining the
last real report and showing increasing uncertainty was explained as a
possible improvement. It was not implemented in this scheduling release.
