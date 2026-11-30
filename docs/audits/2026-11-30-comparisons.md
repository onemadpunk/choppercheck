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
