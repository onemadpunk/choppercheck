# Architecture

Implementation baseline: `e79221d`, 30 November 2026. For measured health see the [dated audit](audits/2026-11-30.md).

## Components

```mermaid
flowchart LR
  Browser[React app / PWA] --> Direct[airplanes.live direct request]
  Browser --> Worker[Cloudflare flight and weather relay]
  Worker --> Pool[One FlightPool Durable Object / SQLite]
  Pool --> Aircraft[adsb.fi / airplanes.live / FlyItalyADSB / adsb.lol]
  Worker --> Weather[Open-Meteo / AviationWeather METAR and TAF]
  Worker --> Marine[BarentsWatch / AISStream / NOAA NDBC]
  Browser --> Fallback[Direct Open-Meteo fallback]
  Browser --> Other[Map tiles / RainViewer / lightning / aircraft photos]
  Pi[Home readsb / tar1090 feeder] --> Networks[Receiver networks]
  Networks --> Aircraft
```

The Pi's role is feeding network observations. There is currently no direct Pi-to-Worker connection in this code.

| Area | Main files |
| --- | --- |
| Application state, polling, routing by view and persistence | [`src/App.tsx`](../src/App.tsx) |
| Map and overlays | [`RadarMap.tsx`](../src/components/RadarMap.tsx), [`WeatherStreamlineCanvas.tsx`](../src/components/WeatherStreamlineCanvas.tsx) |
| Crew dashboard | [`SimpleHome.tsx`](../src/components/SimpleHome.tsx) |
| Weather/planner UI | [`HelideckWeatherPanel.tsx`](../src/components/HelideckWeatherPanel.tsx) |
| Aircraft decoding, expiry and pooling | [`radarService.ts`](../src/services/radarService.ts), [`aircraftDecoder.ts`](../src/data/aircraftDecoder.ts) |
| Forecast requests and processing | [`multiModelWeatherService.ts`](../src/services/multiModelWeatherService.ts), [`weatherFetch.ts`](../src/services/weatherFetch.ts) |
| Weather limits, solar times, estimated deck motion and SAR | [`solarAndMetUtils.ts`](../src/utils/solarAndMetUtils.ts) |
| Asset registry | [`installationsAndAirports.ts`](../src/data/installationsAndAirports.ts) |
| Worker entry and routes | [`relay/src/index.ts`](../relay/src/index.ts), [`relay/src/relay.ts`](../relay/src/relay.ts) |

The later pooling repair adds SQLite storage only for the shared aircraft collector. There is no user account system or live satellite ADS-B integration. Public Bristow and OHS schedule adapters now use the same collector, keyed by operator/base/date; they do not match schedules to radar targets.

## Aircraft collection and pooling

The visible map selects one or more shared regions. The browser asks for regions sequentially, nearest first, so a failed region cannot erase successful ones:

| Region | Centre | Radius |
| --- | --- | --- |
| `north-sea` | 58.7, -0.5 | 250 NM |
| `uk-ireland` | 54.2, -5.8 | 250 NM |
| `south-uk` | 51.2, -1.5 | 250 NM |
| `norway-central` | 65.4, 7.5 | 250 NM |

For each region, `fetchRegionSnapshot()` requests airplanes.live directly from the browser and the Worker in parallel. The Worker asks every eligible source in parallel and returns separate `feeds[]` entries, preserving their source and provider timestamp. The top-level `ac` can be empty even when `feeds[]` contains aircraft; consumers must understand the pooled contract.

The browser validates each snapshot, normalises records, merges aircraft by hex and selects the freshest observed position. `keepIdentity()` preserves callsign/registration/type/operator fields omitted by another provider. Identity memory lasts 20 minutes. Unknown routes, departure times and destinations remain unknown.

Position age is calculated using the provider time minus `seen_pos`. Positions older than 45 seconds are removed from the live set. Helicopter reports remain separately for at most ten minutes in page memory, at their original coordinates and timestamp. The optional grey last-seen map layer is off by default. Retained reports are excluded from live target selection, alerts, turnbacks and ETAs. Display prediction is limited to 10 seconds, uses reported speed and track, and does not advance the observation timestamp or fabricate a measured trail. The UI separately filters category, operator and proximity.

Aircraft polling starts immediately when visible and waits at least five seconds **after the request finishes** before repeating. Hidden pages abort the current aircraft poll and stop that timer. Turnback history exists only while the app runs; it is not a flight-history archive.

Ground helicopter observations now use a separate display path. Only the
provider's explicit `alt_baro: 'ground'` sets `onGround`; zero numeric altitude,
low speed and proximity do not establish ground status or a rig landing. Pool
all states by original observation time before splitting airborne and ground
arrays (ground wins equal-time ties). Page memory shares the same latest-state
decision, so an older airborne fix cannot revive a helicopter after a newer
ground report, and a newer departure removes the ground marker. Ground reports
are fixed observations for up to ten minutes; after 45 seconds they are labelled
last reported on ground, current status unknown. They are visible in
Crew/Flights, the Pro flight panel and map, outside airborne prediction, alerts,
ETAs and turnback updates. Ground vehicles/towers remain excluded. No ground
position is created when providers have supplied none. These are general traffic
reports, not rig-summary information or a confirmed departure/flight assignment.

## Cache boundaries and upstream usage

The Worker has an instance-local `Map` plus `caches.default`. Relevant successful-response TTLs are:

| Data | Worker TTL |
| --- | --- |
| Aircraft region | 5 seconds |
| Public operator schedule | 120 seconds (30-second collector failure backoff) |
| Current weather / METAR | 5 minutes |
| Open-Meteo forecast, marine and elevation pass-through | 10 minutes |
| Mobile rigs | 30 minutes |
| Buoys | 15 minutes |
| Nearby vessels | 5 minutes |

The instance-local memory is not a global store. Cloudflare's programmatic [Cache API is local to a data centre](https://developers.cloudflare.com/workers/reference/how-the-cache-works/) and is not itself a global request/quota coordinator. The later repair introduces the one named `FlightPool` Durable Object, configured with SQLite storage, to collect all regions. Its answers, provider cooldowns and slow-source reuse survive completed-collection restarts. Edge and collector in-flight maps combine concurrent misses. There is no Cron/background collector; requests drive collection.

See the [repair report](audits/2026-11-30-pooling-fix.md) for normal/restart acceptance tests, limits, deployment state and remaining coverage gaps. With four configured regions, adsb.lol uses a 60-second per-region interval for a configured feeder key and 780 seconds without one; stale live positions are omitted. FlyItaly defaults to 40 seconds per region until whitelisted upstream quota headers demonstrate that five-second collection fits both minute and monthly limits. Provider requests are also paced globally within the collector. An account-wide entitlement/quota guarantee across unrelated key users is not implied.

## Aircraft identity references and photographs

Live-feed identities are pooled first. `aircraftDirectory.ts` then fills gaps
from checked exceptions or selected-aircraft references already loaded in
that browser, preserving all observation timestamps/telemetry. Conflicting
reported registration/type wins. `identityReference` labels the supplied
fields, source and check date separately from position provenance.

The shared Mictronics snapshot is generated at Pages build time and weekly
from a versioned, ODC-By export. Small static JSON shards are loaded lazily
from ChopperCheck; visitors do not download the whole dataset or contact
Mictronics. `aircraftDossier.ts` combines reference lookup, remaining ADSBDB
metadata and separately credited photo services. A registration learned from
metadata participates in the photo fallback. Photo/ADSBDB requests are still
per-selected-aircraft browser requests with short result/error caching, not
part of the globally coordinated position collector. See the
[release report](audits/2026-12-04-aircraft-directory.md).

## Weather and observations

`weatherFetch.ts` tries a recent memory result, the shared relay, direct Open-Meteo, then a saved raw response. Raw-response freshness is eight minutes; stale fallback is allowed up to twelve hours and has a stale notice. Duplicate in-browser weather requests are combined. A direct 429 creates a one-minute cooldown.

The baseline Open-Meteo pass-through checked host cooldown before cache lookup. The repair serves valid cached forecasts first and combines concurrent same-instance cache misses. Crew Today/Flights/Rigs screens skip map-grid and flight-corridor forecasts; the compact crew map also skips the grid while its weather overlay is off.

`data/weatherGrid.ts` defines 48 fixed background locations. Three southern
rows span Ireland and Britain; five northern rows retain the original
offshore spacing. The Ireland extension redistributes points rather than
adding requests or increasing the location count. This is coarse pattern
shading; rig and corridor forecasts query separate locations. See the
[Ireland coverage report](audits/2026-12-04-ireland-weather.md) for release
state, wider southern spacing and the unchanged weather-budget limitations.

`App.tsx` separately stores processed per-rig forecasts in localStorage for up to 48 hours and discards elapsed forecast hours on restore. This is different from the raw-response cache. Weather refresh currently runs on a ten-minute timer; do not assume every background task uses visibility-aware aircraft polling.

The model IDs are `ukmo_seamless`, `icon_seamless`, `ecmwf_ifs025`, `gfs_seamless` and `gem_seamless`. Marine fields are separate. Missing model fields can be filled from another real model with source/missing-data annotations. Consensus excludes models with required gaps. A seven-day request does not guarantee every field from every model has 168 values.

Cloud ceiling and deck-height wind include derived calculations. Pitch, roll, inclination and SHR are estimates from waves/swell, not vessel HMS measurements. A red estimated deck does not by itself become an official operating status. METAR/TAF and nearby buoy/platform observations are separate measured inputs with their own locations and timestamps.

The model route check samples the selected model along the direct track and 18 NM dog-leg alternatives, with a coarse-grid fallback that does not claim detailed detour clearance. Lightning risk is forecast-derived; optional actual lightning strikes use a separate WebSocket subscription.

The configured wind/sea/cloud thresholds and HCA categories are code assumptions with cited comments and tests. This audit checks software behaviour, not operator-specific approval or a full independent validation of the underlying standards. The released SAR reference panel now supplies distances and estimated transit information without choosing a winch or landing transfer. It does not determine a routine crew-change method.

## Tracking gap display

The subsequent [tracking-gap display](audits/2026-12-05-tracking-gaps.md)
uses independent `helicopterMotion.ts` geometry. Guarded 10–120-second
estimates have a faded marker, age, fixed source point and dashed tether.
Qualified selected route estimates can supply the displayed geometry.
Live arrays, trails, alerts and ETA inputs remain unchanged. The remembered
`choppercheck_motion_estimates` setting changes display only. The report
documents the guards and their unvalidated accuracy limits.

`offshoreCheck` in regular region replies exposes only shared-slot state,
deadline, target interval, active-area count and metadata time. Frontend
status uses these replies, with no independent health/provider polling.
A shared deadline is not a per-aircraft refresh or arrival guarantee.

## Night coverage scout

The night coverage scout uses `src/services/coverageScout.ts` to compare raw
fresh observations across the browser's loaded inputs, including direct
Airplanes.live. The browser sends only region and extra Radixwave identifiers
to the uncached `/api/coverage-hint` control route, at most every 20 seconds
per active region. No direct provider positions are uploaded. The named
Durable Object checks each nomination against its own fresh airborne
helicopter records and fresh core-feed duplicates, coalesces hint writes,
and persists a 45-second hint. Hints cannot create area demand or positions.
Other viewers' positive comparisons expire naturally; one empty comparison
does not veto them. Unavailable/incomplete feeds cannot establish universal
absence. No FR24 polling is involved.

`RADIXWAVE_NIGHT_SCOUT=true` enables a 60-second global surplus-funded scout
outside the existing 05:00–19:00 UTC priority window. Validated additional
reports can use the existing ten-second global burst while surplus remains.
Both areas share each slot, selected by oldest snapshot; two active areas
therefore normally get approximately 120-second scouts or 20-second burst
reservations, plus transport latency. The governor falls back to weighted
pacing when released surplus is low. Future allocation, monthly cap/reserve,
Free-plan verification and trial expiry remain independent guards. Normal
cadence can be reconsidered from its last reservation, while provider/lease
backoff deadlines cannot be shortened. Existing Pi software needs no update.

## AIS and buoys

`/api/rigs` obtains BarentsWatch positions for registry MMSIs and briefly listens to AISStream for missing rigs. Fresh timestamps are displayed, but no maximum age is enforced for returned rig fixes, and missing timestamps can be replaced by request time. The frontend applies returned coordinates in memory. It does not persist those live AIS fixes for offline reload.

`/api/vessels` searches around a selected installation and returns inferred roles from vessel names/type codes. It does not confirm which ERRV is assigned to a rig. The two providers use different geographic rectangles; the UI's "none in 10 NM" wording is stronger than the backend's scan and error reporting support.

`/api/buoys` parses NOAA NDBC's latest observations within UK/North Sea bounds. The 24-name lookup improves labels; it is not a guarantee of 24 active stations. The browser picks up to three nearby observations within six hours and 150 NM. Observe each station's actual fields: some report wind or pressure without waves.

## PWA and sharing

`JourneyProvider` holds up to six legs in `choppercheck_journey_v1` localStorage.
`JourneyView` is a tab in Crew and Pro; manual connections remain user entries,
and published legs retain a source/base/date/row snapshot. It groups supported
near-date source refreshes through the existing 120-second schedule cache and
visibility-aware polling. Five-minute current-board and fifteen-minute saved
status limits are distinct from aircraft report expiry. `journeyPositionMatch`
uses exact dated callsigns (or qualified short operator numbers), latest state
per hex and explicit ambiguity/date/completion guards. It returns original
reports, never new positions, routes, alerts, departures or confirmed legs.
The plan is not uploaded or synchronised between devices. See the
[journey report](audits/2026-12-05-journey-view.md) for its limits and checks.

Vite's PWA plugin precaches the application shell and caches map tiles/fonts. Forecast persistence is handled separately as described above. Cached shell availability does not imply live radar, a full offline basemap or a preloaded forecast.

Shared links accept rig IDs/codes and optional `gust`, `wave`, `ceil`, `hdg`, `pr`, `inc`, `shr` and `daylight` parameters. Restrictions/favourites live on the browser, not a server account. PNG cards are drawn on a 1080-pixel-wide canvas; native sharing or download depends on browser support and loaded forecast summaries.

## Public operator boards

`/api/schedules?operator=<source>&base=ICAO&date=YYYY-MM-DD` accepts allowlisted source/base combinations and nearby calendar dates. Sources are Bristow, OHS, NHV (Aberdeen current day) and `Sumburgh Airport` (EGPB current day). Shared metadata in `src/types/schedules.ts` controls source URLs and supported bases/dates on both server and browser. CHC remains an explicit official-link fallback: its public page timed out during this investigation.

`relay/src/schedules.ts` reads Bristow JSON, OHS's read-only lookup, NHV's public Aberdeen schedule and HIAL's two published HTML movement tables. HIAL rows must contain the requested day/month; wrong-day pages and changed columns fail closed. Only recognised offshore prefixes BHL/ULR/HKS/NHZ are included. Airport departures and arrivals remain separate rows, including separate scheduled arrival and departure fields. Only literal appropriate `Departed at` / `Landed at` status text supplies an actual time; `On Time` supplies neither. NHV's official frontend labels its two Schedule time fields ETD/ETA, so they remain estimates. Its live Aberdeen response was empty; populated mapping is based on the official frontend and synthetic tests, not a populated live verification.

Boards share one persisted collector retrieval per source/base/date for 120 seconds, including concurrent readers; failures back off. React renders text, not upstream HTML. Source, retrieval time and publisher update labels remain distinct. Saved browser boards expire after 15 minutes. Current-only sources are never relabelled for a historical/future date, and old base/date results cannot render under a changed selection. Source filters, destination/flight search and airport direction filters are available in Crew and Pro flight panels. Conflicting sources stay separate; there is no combined verdict, automatic aircraft/rig match, radar position, ETA or alert created from a board entry.
