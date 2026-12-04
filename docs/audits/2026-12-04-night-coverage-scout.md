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
Release verification is pending.
This is a scheduling improvement, not proof that Radixwave sees any particular
missing helicopter or that ChopperCheck now matches FR24.
