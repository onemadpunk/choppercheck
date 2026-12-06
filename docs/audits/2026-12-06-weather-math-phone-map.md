# Weather calculation repairs and phone map space

Started from clean main `4ef6d3b`; the deployed app was `c78e755` (PR #56).
The user approved repairing three reproduced formula defects and reclaiming
phone map space without making useful information harder to reach.

## Calculation changes

- Spatial wind direction now uses a circular mean with the existing spatial
  weights. Equal 359°/1° bearings give 0°, rather than 180°. Calm samples do not
  supply a bearing; cancelled/opposing vectors return a null direction. Wind
  speed remains the existing scalar interpolation, not a vector resultant.
- The context-aware daily summary now preserves even one CAUTION hour, counts
  an absent selected model as incomplete, and cannot report GO with zero GO
  hours. The existing policy of one HOLD hour producing CAUTION and two
  producing HOLD is retained. Missing gust, cloud and freezing readings are
  excluded from extrema; wholly absent readings stay null, with missing-data
  labels in the calendar and exports, rather than invented values.
- FPSO encounter geometry keeps the true 0–180° relative angle. Following
  swell at 180° no longer becomes beam swell at 90°. The existing sine-based
  generic estimate remains symmetric fore/aft. That is a limitation of the
  heuristic, not proof that an actual hull responds identically in both seas.

New regression cases cover wrap-around, spatial weighting, calm/cancelled
bearings, partial/missing days, retained HOLD aggregation, and swell orientation.
These tests establish implementation behaviour, not operational validation.

## Phone layout

Below 640 px, the installation choices stay in one visible row with 44 px
touch targets. Default descriptive copy remains available to screen readers;
selection exceptions, selected-company context and empty favourites remain
visible. Header padding is reduced. The map controls are paired into two
columns, retaining every previously visible control and its 44 px target.
The rig/weather shortcuts wrap instead of clipping. Seven-day weather is
still directly accessible from the header and minimised rig card.

The calendar's existing explanatory legend follows the seven day cards; its
heading and estimate note are shortened and card padding reduced. This
retains the information while fitting the complete week on shorter phones.
No flight pooling, provider requests, quota policy or paid access is changed.

## Verification and remaining limits

The updated weather-access smoke checks 320×760, 390×844 and 390×680 Pro map
geometry, touch sizes, unobscured controls, directly accessible installation
choices and weather, plus the existing Crew/Pro/simple weather paths and
unavailable forecast. All seven day cards must be in the viewport on arrival.
At 320×760 and 390×844 the installation row measures 52 px and the controls
236 px. Synthetic screenshots are layout evidence, not real weather evidence.

TypeScript, hook-order lint, all 220 tests, production build and all existing
browser smokes pass locally. The access smoke now covers ten cases, including
a short phone with missing gust data. Initial viewport-only checks missed the
footer covering card bottoms; the smoke now also hit-tests every card bottom
to reject clipping or overlays. The corrected short-phone screenshot was
inspected: all seven complete cards sit above the footer without scrolling.
PR #57 merged as `eaacb88c5c585211e89e1e9232bf1e641b3d39ae`.
CI run `47672059764` and Pages run `47672542284` succeeded, including the
full browser checks on the final revision. No relay deployment was needed.
At 16:26 UTC on 6 December, the public `index-DndiKrFN.js` matched the local
build. One disposable 390×680 context verified the compact map, visible
installation choices and unobscured 44 px controls. One minimised-card weather
action opened all seven real day cards, including their bottoms above the
footer; Crew also opened all seven directly. Deliberate reopening restored the
week after deep scrolling. Home selection persisted, with no page errors or
horizontal overflow. Public phone screenshots were inspected. The user's
browser/profile was not used. See the [release receipt](2026-12-06-weather-math-phone-map-release.json).
These are access/layout observations, not validation of the forecast values.

This is not a claim that every weather formula or limit has been validated.
Further review remains for the FPSO coefficients/vessel response, sampled
temperature-layer averaging, the conservative deck-height wind floor, model
resolution assumptions and the applicability of operational thresholds.
The unused legacy `buildSevenDayFlightWindowSummaries` export is not the live
context-aware assessment path and still needs consolidation in a later review.
