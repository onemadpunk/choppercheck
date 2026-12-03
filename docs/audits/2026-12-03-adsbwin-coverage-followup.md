# Additional helicopter position found on adsb.win, 3 December 2026

Later evidence: the [12:09–12:10 free API test](2026-12-03-radixwave-free-api-test.md)
successfully returned current HKS38N positions. The earlier API-availability
uncertainty below is therefore resolved for this segment; provenance and
public-buffer permission remain unresolved. No production integration changed.

Baseline: `a96a84b`. This follows the [wider source search](2026-12-03-unexplored-position-sources.md). The user requested further checks, with demonstrated missing-aircraft coverage required before another account or feeder is worthwhile.

**Positive coverage lead:** adsb.win displayed a current HKS38N / G-EMEH / 407f56 / EC75 offshore position while the checked ChopperCheck inputs returned no matching aircraft. This establishes a useful additional public-map observation, not permission or proven API availability for integration. The missing-helicopter gap is not fixed on ChopperCheck.

## Paired evidence

All times are UTC on 3 December. Public pages were inspected through their visible browser interfaces. No private map endpoint was extracted or queried.

| Time | Surface | Observation |
| --- | --- | --- |
| 11:43 | [FR24 HKS38N](https://www.flightradar24.com/HKS38N/42d4540d) | G-EMEH, EC75, terrestrial ADS-B, 60.02916, 0.08269, barometric altitude 3,675 ft, speed 136 kt |
| 11:44:09–21 | Existing public feeds and North Sea relay | Airplanes.live, adsb.fi, adsb.lol and relay each returned HTTP 200; none contained 407f56 |
| Approximately 11:51 | [adsb.win live map](https://map.adsb.win/) | Selected offshore marker identified as HKS38N, G-EMEH, EC-175; altitude 3,500 ft, speed 133–134 kt, track 202°. The live marker had a plotted recent track and changing telemetry |
| 11:51 | FR24 | Same aircraft, 59.76209, -0.13733; 3,500 ft, 134 kt |
| 11:52:05–15 | Existing public feeds and North Sea relay, repeated | All four requests HTTP 200, still no 407f56. Relay contained FlyItalyADSB, ADSBHub and adsb.fi snapshots with 80, 93 and 84 aircraft respectively |
| Approximately 11:53 | [adsb.win aircraft page](https://adsb.win/aircraft/407f56) | Explicit live flight HKS38N, 3,500 ft, 132 kt, updated 29 seconds ago; its live-map link contained position 59.731037, -0.162617 |
| 11:53 | FR24 | 59.6971, -0.19025; 3,500 ft, 134 kt |
| Approximately 11:53–54 | adsb.win aircraft page, subsequent observation | HKS38N, 3,500 ft, 133 kt, updated 16 seconds ago; live-map link changed to 59.698242, -0.189331 |

The two maps are not synchronised samples: the nearby changing positions, matching identity, altitude and speed support a current-aircraft comparison, not exact message equivalence. The aircraft-page update ages provide stronger freshness evidence than the map's global `Updated 1s ago` badge. FR24's precise receiver and last receiver timestamp were not verified. adsb.win did not expose network-owner provenance for the selected observation.

The [sanitised receipt](2026-12-03-adsbwin-coverage-followup.json) records the source probes and hashes of ignored local raw responses. The North Sea relay query is not an all-region census. This is one demonstrated flight segment, not a measure of total fleet or whole-route coverage. No positions from either comparison map were added to ChopperCheck.

## Free access and the unresolved rights question

[Radixwave pricing](https://radixwave.com/pricing/) lists a $0 Free plan with 25,000 monthly units and a $0 Feeder plan with 100,000 units while contributing. A unit covers up to 250 returned aircraft; Free/Feeder stop at their allowance. Feeder also lists one stream capped at 500 aircraft, without per-message units. [API documentation](https://radixwave.com/docs/) says Free requires no card. These are published offers, not an activated entitlement.

For scale, a single nonempty one-unit request every five seconds uses 518,400 units over 30 days, exceeding both free REST allowances. Every 30 seconds uses 86,400 units before other calls and larger responses. This arithmetic does not authorise a polling rate or establish suitable stream rights.

[adsb.win's licence](https://adsb.win/privacy-license) distinguishes its own feeder observations from partner data licensed only for display on its pages. It warns that the current live API merges these sources and that restricted rights still apply. The selected helicopter's provenance was not shown. A position visible on the map therefore does not establish that the same fix may be redistributed by ChopperCheck.

[Radixwave terms](https://radixwave.com/terms/), sections 3, 5 and 6, describe non-commercial Free/Feeder projects and public attribution, but separately restrict raw-data redistribution and competing data services without an agreement. ChopperCheck's server-side shared JSON buffer needs explicit clarification under those provisions and the partner-data restriction. No account, key, trial, agreement or feeder was created, and no provider was contacted.

## Concrete next checks

Before integrating, establish whether the observed HKS38N positions came from their own licensable receivers or a display-only partner, and whether the documented API/stream can supply those same observations. Obtain a no-cost permission covering ChopperCheck's non-commercial public map, its private collector, short shared cache and browser JSON responses, with required provenance and attribution. Any outreach requires the user's instruction to send it.

If both checks succeed, compare the licensed feed during further UK/Norwegian offshore flights before claiming general gap closure. Keep the existing feeds pooled: this one positive segment does not show that adsb.win replaces them.

The SDRmap page also progressed from an empty initial table to loaded aircraft rows during this follow-up. No HKS38N match was visible in that table, but source freshness and list scope were not established; this remains an inconclusive coverage check. Other unresolved networks were not reclassified as absent merely because an earlier page failed to load.

No application or Pi configuration changed. Validation for this documentation: receipt JSON parsed, probe assertions checked and `git diff --check` passed. Application tests were not rerun because production code was unchanged.
