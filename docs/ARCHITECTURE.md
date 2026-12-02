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

## Weather and observations

`weatherFetch.ts` tries a recent memory result, the shared relay, direct Open-Meteo, then a saved raw response. Raw-response freshness is eight minutes; stale fallback is allowed up to twelve hours and has a stale notice. Duplicate in-browser weather requests are combined. A direct 429 creates a one-minute cooldown.

The baseline Open-Meteo pass-through checked host cooldown before cache lookup. The repair serves valid cached forecasts first and combines concurrent same-instance cache misses. Crew Today/Flights/Rigs screens skip map-grid and flight-corridor forecasts; the compact crew map also skips the grid while its weather overlay is off.

`App.tsx` separately stores processed per-rig forecasts in localStorage for up to 48 hours and discards elapsed forecast hours on restore. This is different from the raw-response cache. Weather refresh currently runs on a ten-minute timer; do not assume every background task uses visibility-aware aircraft polling.

The model IDs are `ukmo_seamless`, `icon_seamless`, `ecmwf_ifs025`, `gfs_seamless` and `gem_seamless`. Marine fields are separate. Missing model fields can be filled from another real model with source/missing-data annotations. Consensus excludes models with required gaps. A seven-day request does not guarantee every field from every model has 168 values.

Cloud ceiling and deck-height wind include derived calculations. Pitch, roll, inclination and SHR are estimates from waves/swell, not vessel HMS measurements. A red estimated deck does not by itself become an official operating status. METAR/TAF and nearby buoy/platform observations are separate measured inputs with their own locations and timestamps.

The model route check samples the selected model along the direct track and 18 NM dog-leg alternatives, with a coarse-grid fallback that does not claim detailed detour clearance. Lightning risk is forecast-derived; optional actual lightning strikes use a separate WebSocket subscription.

The configured wind/sea/cloud thresholds and HCA categories are code assumptions with cited comments and tests. This audit checks software behaviour, not operator-specific approval or a full independent validation of the underlying standards. The released SAR reference panel now supplies distances and estimated transit information without choosing a winch or landing transfer. It does not determine a routine crew-change method.

## AIS and buoys

`/api/rigs` obtains BarentsWatch positions for registry MMSIs and briefly listens to AISStream for missing rigs. Fresh timestamps are displayed, but no maximum age is enforced for returned rig fixes, and missing timestamps can be replaced by request time. The frontend applies returned coordinates in memory. It does not persist those live AIS fixes for offline reload.

`/api/vessels` searches around a selected installation and returns inferred roles from vessel names/type codes. It does not confirm which ERRV is assigned to a rig. The two providers use different geographic rectangles; the UI's "none in 10 NM" wording is stronger than the backend's scan and error reporting support.

`/api/buoys` parses NOAA NDBC's latest observations within UK/North Sea bounds. The 24-name lookup improves labels; it is not a guarantee of 24 active stations. The browser picks up to three nearby observations within six hours and 150 NM. Observe each station's actual fields: some report wind or pressure without waves.

## PWA and sharing

Vite's PWA plugin precaches the application shell and caches map tiles/fonts. Forecast persistence is handled separately as described above. Cached shell availability does not imply live radar, a full offline basemap or a preloaded forecast.

Shared links accept rig IDs/codes and optional `gust`, `wave`, `ceil`, `hdg`, `pr`, `inc`, `shr` and `daylight` parameters. Restrictions/favourites live on the browser, not a server account. PNG cards are drawn on a 1080-pixel-wide canvas; native sharing or download depends on browser support and loaded forecast summaries.

## Public operator boards

`/api/schedules?operator=Bristow|OHS&base=ICAO&date=YYYY-MM-DD` accepts only verified operator/base combinations and nearby calendar dates. `relay/src/schedules.ts` reads the public Bristow JSON board and OHS board's read-only flight lookup. React displays normalised text, not returned HTML. Source, retrieval time and any unconverted operator update label remain distinct. Scheduled/actual departure and estimated/actual arrival are separate nullable fields. Empty boards, unsupported bases, failed retrieval and a saved board are separate UI states. Saved boards expire after 15 minutes in the browser. CHC and NHV remain official external links. Neither departure status nor a route label confirms the destination of a radar target.
