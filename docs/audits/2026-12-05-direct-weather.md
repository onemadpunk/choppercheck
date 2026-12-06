# Direct seven-day weather access — user correction

Work started 5 December 2026 from main `f19a682`, deployed application
`e5f051c`. The user reported that selecting Glen Lyon and getting a seven-day
overview now took extra steps, and important information was being hidden.
Earlier checks established feature presence and working controls, but did not
adequately check the shortest path or the forecast visible on arrival.

## Access correction

- **7-day weather** is explicit on the selected-rig header in Pro and the rig
  title on Crew Today. The Crew map header and simple rig-card link use the
  same clear label. A minimised Pro rig card has its own direct weather action;
  expanding the card or the Layers drawer is unnecessary.
- The existing seven-day calendar is moved immediately below the weather
  header, ahead of detailed observations, settings, limits and SAR reference.
  Its day/hour selections, source values, statuses and calculations are kept.
  All seven day cards appear together on phones in a four/three grid, replacing
  the sideways strip. A forecast-estimate/operator-decision note stays visible.
- Reopening weather explicitly resets its panel scroll to the week; selecting
  another location also resets that panel. Background data updates and day/hour
  selection do not reset it. An unavailable forecast has an explicit state,
  rather than an indefinite loading message or an invented seven-day answer.
- The desktop quick location selector is restored outside Tools. It and the
  existing Tools selector share the original grouped options and selection
  handler. Selecting a location keeps its established home-rig behaviour.
  Saved favourites, installation filters and the opening-layout preference are
  not cleared. Other weather/rig details remain below the overview.

No weather model, operating threshold, forecast calculation, source budget,
collector, Pi configuration or paid service is changed. Existing factual-review
items remain open. This repairs access, not operational validation.

## Verification

`smoke:weather-access` uses disposable Chromium contexts and intercepted
multi-model/marine responses, with model-suffixed fields and varied daily gusts.
Crew and Pro are checked at 320/390/1366 pixels, with an additional legacy
Simple case and unavailable-forecast case. Checks cover one weather click from
the rig/header, all seven cards inside the initial viewport without scrolling,
day selection, repeated opening after deep scrolling, map-marker/minimised-card
paths, direct desktop location selection, retained details and unchanged home
rig. It deliberately checks geometry and actions, not only DOM presence.

The first harness copy lacked multi-model field suffixes; those synthetic
responses were corrected. An overly specific raw-gust expectation was replaced
with a positive displayed value check because the existing deck-height
adjustment changes it. A deep-scroll assertion was limited to detailed views:
Simple intentionally has less content. These are test-harness corrections,
not provider observations or changes to forecast calculations.

Local TypeScript, hook-order lint, all 217 tests and production build pass.
The access smoke passes seven populated cases (nine check groups each) and
the unavailable case (three groups). Existing Crew, weather-signal, aircraft,
tracking, journey, panel and whole-site smokes pass. Phone and desktop weather
screenshots were inspected. Existing Vite config/chunk-size warnings remain.
PR #56 is merged as `c78e755`. CI and Pages completed successfully; no relay
deployment was needed. The [release receipt](2026-12-06-direct-weather-release.json)
records the run identifiers and checks. At 00:02 UTC on 6 December the public
bundle `index-QfFXxOWa.js` matched the local build. One disposable phone context
opened Glen Lyon's weather in Pro, then Crew, using one visible weather action
in each. Both rendered seven real forecast day cards entirely inside the first
viewport, with no sideways scrolling. Deliberate reopening from deep details
returned to the week. No page errors or horizontal overflow were observed;
the home rig stayed Glen Lyon. The live phone screenshot was inspected.
These observations establish access and layout, not accuracy of the displayed
forecast statuses or operating thresholds.
The user's browser/profile is not used for checks; public QA uses a disposable
context so `?new=1/0` cannot change the user's saved opening choice.
