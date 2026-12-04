# Helicopter refresh gaps, 4 December 2026

Baseline: main `f704ee4`, deployed aircraft code `312efd8`.

## HKS18F / G-WNSV

At 13:07 UTC, the live North Sea pool contained HKS18F through Radixwave,
but its position was about 83 seconds old. FlyItalyADSB, ADSBHub, adsb.fi
and a valid direct Airplanes.live response had no matching aircraft. FR24's
visible flight panel identified the same registration/hex, with terrestrial
ADS-B, and its displayed position changed during the manual comparison.

At 13:09:38 UTC a newer Radixwave report reached ChopperCheck: original
position age 42.5 seconds, inside the 45-second live window. The actual Crew
Flights / Loaded coverage search had also displayed it in Last seen when
older. The default within-50-NM-of-Glen-Lyon filter was additionally active
before selecting Loaded coverage; general traffic outside that circle is
not shown by that rig-specific view.

This is a demonstrated refresh gap, not evidence that Radixwave never carries
the aircraft. The existing global minimum of 75 seconds exceeded the live
window; two active offshore areas could wait longer as they shared that
cadence. A later 13:14 sample had HKS18F retained at about 123 seconds old.
The fix must preserve observation times and the live-age cutoff.

## NHZ631 / NHX631 / G-NHVJ

FR24's visible 13:14 UTC panel identified G-NHVJ, hex `407b4d`, and explicitly
labelled its source **Space based ADS-B**, tracked via **Aireon**. Neither
callsign alias, registration nor hex was in the checked North Sea pool or
valid direct Airplanes response. This sample is a different missing-source
case; faster polling does not establish access to its satellite report.
No FR24 data was ingested or copied into the public map. The
[flight page](https://www.flightradar24.com/NHZ631) is a changing live source.

## Norwegian sample

At 13:16 UTC, Norway Central contained fresh HKS380 / LN-OQI through FlyItaly
and direct Airplanes, while the Radixwave copy of that aircraft was roughly
201 seconds old. ADSBHub had retained DOC42 and DOC41 reports. This proves
some current Norwegian helicopter coverage and another stale Radixwave
snapshot, not completeness across Norwegian waters. Southern Norwegian
offshore operations can fall in the North Sea rectangle as well.

## Spend accumulated unused quota during active daytime demand

The new opt-in `RADIXWAVE_UNUSED_QUOTA_BURST=true` permits ten-second global
reservations while there is enough unused allocation from elapsed portions
of the month. The existing day/night weighting determines how much has been
released; only the surplus over production reservations funds faster calls.
Future portions retain their allocation. Start with at least 120 released,
unused units and return to normal pacing below ten, avoiding constant mode
switching. At night the minimum remains ten minutes. Idle demand still
expires after two minutes and does not cause standing collection.

The existing durable reservation, one-time Pi job, Free/no-billed-overage
verification, provider usage reconciliation, hard monthly ceiling, 1,000-unit
reserve and 1 January expiry remain in force. This creates no new budget and
does not extend the trial. Existing Pi software can already execute the jobs;
no Pi installation or renewed SSH access is required. Both rectangles share
the faster cadence and their existing oldest-snapshot rotation. Publication
still includes the Pi upload delay, source observation age and edge caching.

This improves freshness while accumulated surplus is available. Once it is
spent the collector resumes its normal sustainable pacing, so continuous
FR24 parity is not promised. Source outages and satellite-only reports remain
distinct issues. Aircraft older than 45 seconds still become retained reports.

## Validation

TypeScript, hook-order lint, all **166** normal tests and the build passed.
Wrangler 4.169.1 dry-run validated the Worker and binding without deployment.
Budget simulations cover continuous demand and three-/ten-day idle periods
in 28-, 29- and 31-day months: the hard cap is respected and the last day
retains requests. A two-area Pi exchange test covers fresh report ages,
durable surplus mode, three reservations and no duplicated leases for 100
simulated viewers across restart. Raw diagnostic responses stay ignored.

Release and fresh post-deployment comparison are pending at preparation time.
