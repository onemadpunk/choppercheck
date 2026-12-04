# Distinct weather-event colours, 4 December 2026

Baseline: main `1123116`, live application `52896ce`.

The user observed apparent triggered lightning over land and requested
different colours for distinct weather events. The classifier already
distinguishes triggered conditions, natural thunderstorms and convective
showers, but the canvas painted all three using one severity palette.

## Presentation correction

- Purple identifies estimated triggered-lightning conditions, orange a
  natural thunderstorm signal and blue convective showers. Intensity and
  annotation weight retain severity; colour retains event identity.
- Yellow bolt symbols identify reported Blitzortung strikes. Age changes
  opacity rather than the event colour. Their tooltip and the legend state
  that detection does not establish the triggering cause. The observed
  network is still a separate optional layer.
- The weather key, map-node badges, cursor readout and detailed weather
  descriptions name the actual category. Generic showers are not labelled
  triggered lightning, and unclassified data remains unclassified/grey.
- The cursor previously invented a triggered or shower cause from the
  freezing level when classification was missing. That fallback is removed.
  Existing numeric risk interpolation and assessment thresholds are retained.
  High/moderate assessment reasons likewise no longer invent a cause when
  the type is unknown.
- Categorical shading uses distance-weighted support for each event type.
  Competing types fade through transparency rather than mixing their colours;
  the edge of the sampled support fades too. A smaller display raster and
  anti-aliasing remove the hard pixel blocks. This is presentation smoothing,
  not extra weather resolution or a storm-boundary prediction. No-signal
  samples remain transparent, rather than green "safe" shading. Node labels
  avoid overlapping one another. Wind/vector and other layer interpolation
  are unchanged.
- The layer is named **Lightning / showers (est.)**. Forecast shading and
  observed strikes remain different products. The key explains the sparse
  sampling, missing-data ambiguity and combined-severity route lines.

This does not mask land as safe, provide the operational Met Office
triggered-lightning product, change physical classification thresholds,
expand the query area or add provider requests. Forecast and classification
validation remain separate from software checks.

## Weather-area and free-usage findings

The user also asked whether weather has coverage/usage limits and whether
the area can be expanded while remaining free.

- `fetchSpatialWeatherGrid` currently fetches **48 points**: eight latitudes
  from 51.5 to 61.3 north and six longitudes from -6.0 to 2.4. These points
  are roughly 55–110 NM apart; they describe a broad pattern and cannot
  resolve individual shower cells, regardless of the underlying model's
  advertised resolution.
- The canvas additionally clips heatmap rendering at 49.5–63 north and
  -10.5–6.5 longitude; particles have narrower fixed bounds. Northern Norway
  therefore lacks background-map coverage. Location forecasts and route
  samples are separate from that background grid.
- Adding points increases weighted upstream use. A wider area with the
  same number of points keeps roughly the same request shape but reduces
  detail. Arbitrary viewport requests would multiply distinct cache keys.
- The existing relay caches exact forecast/marine queries for ten minutes
  and combines same-instance concurrent misses. Browser weather memory,
  saved forecasts and rate-limit cooldowns also exist. Weather does **not**
  yet have the durable global usage reservation/cap used by aircraft feeds.
- Open-Meteo's [published Free limits](https://open-meteo.com/en/pricing)
  checked on 4 December list 600/minute, 5,000/hour, 10,000/day and
  300,000/month for non-commercial use. Its [multi-location guide](https://openmeteo.substack.com/p/weather-data-for-multiple-locations)
  and official API discussion [#2153](https://github.com/open-meteo/open-meteo/discussions/2153)
  describe weighted counting: locations, models, variables and duration
  matter, not just the number of HTTP requests.

Recommended prerequisite for a substantial expansion: fixed regional cache
keys, globally shared collection and a conservative weighted request budget,
with capacity reserved for selected-location forecasts and existing features.
Actual usage has not been metered here, so no expansion is certified to fit
Free. No paid tier, account change or coverage expansion is included.

## Validation and release

Six new unit cases cover distinct event identities, severity versus colour,
unknown classifications, transparent no-signal data, observed-strike ageing
and removal of the cold-air cause guess. They also check gradual categorical
opacity transitions, unchanged category hues, no-signal boundaries and fading
outside sample support. The new isolated local weather
smoke uses synthetic mixed weather, checks both the legend and rendered
canvas pixels on phone/desktop, and checks 320px width. Requests are
intercepted; it never changes the user's shared browser preferences.

Local TypeScript, hook-order lint, all **178** tests and the production build
passed. The isolated weather pixel/legend smoke passed phone and desktop,
including the 320px overflow check. Synthetic screenshots were inspected;
they are not evidence of real meteorological conditions. Existing Vite
configuration and bundle-size warnings remain.
The existing Crew smoke passed all 18 checks on each viewport, and the
normal phone/desktop site and weather-panel smoke passed too.

Released in [PR #49](https://github.com/onemadpunk/choppercheck/pull/49),
merge `aea90ff`. [CI](https://github.com/onemadpunk/choppercheck/actions/runs/47422546369)
and [Pages](https://github.com/onemadpunk/choppercheck/actions/runs/47423058871)
both passed. Public HTTP verification found the expected JS/CSS assets and
new category/key labels without interacting with the user's browser.
See the [release receipt](2026-12-04-weather-events-release.json). Ireland's
subsequent grid extension is recorded separately.
