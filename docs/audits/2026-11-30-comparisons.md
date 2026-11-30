# Offshore tracker comparison observations

Bounded read-only observations on 30 November 2026. These are not a comprehensive competitor audit. Positions observed at different times cannot establish simultaneous coverage differences.

## Offshore Data Atlas

- The [helicopter view](https://offshoredataatlas.com/?view=heli#5.88/60.318/-1.399) displayed 20 aircraft, seven labelled live and 13 other retained entries during the afternoon observation. Its [tracker description](https://offshoredataatlas.com/tools/heli-tracker/) identifies adsb.lol, retained last fixes and labelled estimates.
- Its [documented public API](https://offshoredataatlas.com/api/) gave `https://api.ukcsdataatlas.com/api/helicopters`. A single successful response at 14:13:48 UTC identified adsb.lol/ODbL, 450 daily requests, two query areas and a 396-second sweep. This is an additional redistribution/cache path for a network ChopperCheck already uses, not proof of an independent receiver network.
- Two entries labelled live had position ages about 83 and 94 seconds; ChopperCheck's current 45-second cutoff would hide such reports. More visible markers do not alone mean more fresh positions.
- The response supplied original `fix_lat`, `fix_lon` and `last_fix_at` separately from drawing coordinates/status/estimate fields. Its `estimate_max_s` was 456 seconds, differing from the public page's five-minute description. Any future use must retain the original observation time and distinguish estimates from received fixes.
- No integration was added. A possible separately labelled last-seen layer needs its own design: retained/estimated points must not count as fresh traffic, trigger approach alerts or be used as confirmed ETAs/destinations.

## Choppers App

The user identified [the app](https://choppersapp.com/app/) as easier and more professional, with helicopters missing here. Browser inspection around 18:28 UTC confirmed direct shore-base shortcuts, a scheduled-flight panel with operator filters and a check-in link, a detailed aircraft card and weather-layer/time controls in the map view. These are concrete usability patterns worth assessing against ChopperCheck's more crowded controls.

One selected aircraft, HKS246 / LN-OQC, was labelled airborne with 1,925 ft, 140 kt and position time **18:25 UTC**. The card also displayed route BGO → 1QK → BGO, a destination labelled confirmed, departure time, track distance and aircraft-history source links. The observation was several minutes after that position time. Its route confirmation method and position source were not established by this inspection; do not copy those claims or conclude they are wrong merely from the UI.

The version/source panel identified Open-Meteo, MET Norway, EUMETSAT, RainViewer, NSTA and mapping/news sources. It did not establish the helicopter-position provider in the observed panel. No inference of satellite, paid, unrestricted or exclusive flight data is justified from that list.

The aircraft and flight-board presentation is useful evidence for usability work. A fair flight-coverage test still needs concurrent raw/visible observations with the same aircraft, area and timestamps. The earlier HKS38N/HKS977 trace remains separate evidence of specific missing-flight causes.

### Subsequent paired check, approximately 18:45–18:48 UTC

The user reiterated that Choppers App looks and works better. The comparison then examined both loaded sites in the same session. A screenshot of Choppers App showed a map covering nearly the full screen, with weather controls grouped at the edges and a compact forecast timeline. ChopperCheck's current Pro screen showed multiple horizontal control rows, a persistent flight list occupying roughly a third of the width, and another weather control block over the bottom of the map. This supports simplifying that workflow; it does not establish that the same proportions apply to Simple mode or the existing Today preview.

The Choppers App Aberdeen departures panel loaded actual schedule rows with operator, destination, scheduled/actual departure and arrival/status fields. For example, it displayed Bristow 64B to PBLJ as inbound with STD 14:00, ATD 16:27 and ETA 19:09; Bristow 43K to LOMON as inbound; and Bristow 45M as delayed. The status strip also disclosed that the CHC board was unavailable. These were observed display values, not independently validated operator records. This is an implemented schedule-board integration advantage over ChopperCheck's links to external boards; it is not simply a different aircraft marker style.

HKS463 / LN-OQU was visible on Choppers App, labelled airborne at 168 kt / 2,275 ft with an unchanged position time of **18:45:11 UTC**. A paired ChopperCheck UK Overview snapshot completed by 18:47:39 showed 389 aircraft, a FlyItalyADSB source label and no HKS463/LN-OQU. Both sites showed HKS17D, ULR1, BHL64B, BHL43K and ULR87P. Thus the missing-aircraft observation is real at the display level, while the retained report was already over two minutes old and exceeded ChopperCheck's 45-second freshness cutoff. This is consistent with different retention behaviour; it does not identify which provider originally supplied that report or prove that either site had a newer fix.

At approximately 18:48:22, one bounded North Sea area query to each existing public source and the production relay returned 200. None contained HKS463/LN-OQU. The relay returned only FlyItalyADSB (49 aircraft); direct Airplanes.live, adsb.fi and adsb.lol returned 57, 58 and 54 respectively. [The paired evidence](2026-11-30-choppers-paired-check.json) preserves timestamps and scope. These regional queries do not prove absence globally or establish that the aircraft was within the query circle.

Three JavaScript references actually published in the app page (the source list, flight-track contract and main app script) were read for public provider names; that limited inspection did not establish the position provider. No private endpoints, account data or credentials were used, and no competitor code was copied into ChopperCheck.

## Proposed product priorities

These are recommendations from the comparison, not implemented or deployed changes:

1. **Make tracking dependable and honest about age.** Finish the shared collector and entitlement checks; trace fresh missing helicopters by identity/time/area. A separate grey last-seen layer could retain reception gaps with a prominent age, without counting them as live or feeding approach alerts/ETAs.
2. **Give routine crew changes a direct workflow.** Show selected rig/base, weather availability/age, operator schedule status and a concise observed-helicopter list. Verify schedule sources, permission, timestamps and matching before making any route/arrival claims.
3. **Reduce competing controls.** Use the existing Today preview as a starting point, assess its phone/desktop gaps, and consolidate the map's main controls. Keep model comparison, limits and specialist reference details available behind a clear detail action. Preserve the user's combined UKMO default and existing functionality rather than starting a second app.
4. **Keep the factual audit part of the release criteria.** Remove unsupported operational conclusions, distinguish model estimates from measurements, and label missing or uncertain information. The live SAR correction addresses one case, not a completed site-wide validation.

Acceptance checks for a subsequent interface change should include finding a rig, finding a known helicopter, reading its observation age, opening the relevant operator schedule and understanding weather unavailability without entering Pro mode. A visual redesign alone would not resolve feed, schedule or factual gaps. The user has not yet requested a specific redesign implementation or approved a replacement layout.
