# Architecture

Implementation baseline: `e79221d`, 30 November 2026. For measured health see the [dated audit](audits/2026-11-30.md).

## Components

```mermaid
flowchart LR
  Browser[React app / PWA] --> Direct[airplanes.live direct request]
  Browser --> Worker[Cloudflare flight and weather relay]
  Worker --> Aircraft[adsb.fi / airplanes.live / FlyItalyADSB / adsb.lol]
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
| Today-screen preview | [`SimpleHome.tsx`](../src/components/SimpleHome.tsx) |
| Weather/planner UI | [`HelideckWeatherPanel.tsx`](../src/components/HelideckWeatherPanel.tsx) |
| Aircraft decoding, expiry and pooling | [`radarService.ts`](../src/services/radarService.ts), [`aircraftDecoder.ts`](../src/data/aircraftDecoder.ts) |
| Forecast requests and processing | [`multiModelWeatherService.ts`](../src/services/multiModelWeatherService.ts), [`weatherFetch.ts`](../src/services/weatherFetch.ts) |
| Weather limits, solar times, estimated deck motion and SAR | [`solarAndMetUtils.ts`](../src/utils/solarAndMetUtils.ts) |
| Asset registry | [`installationsAndAirports.ts`](../src/data/installationsAndAirports.ts) |
| Worker entry and routes | [`relay/src/index.ts`](../relay/src/index.ts), [`relay/src/relay.ts`](../relay/src/relay.ts) |

There is no application database, user account system, schedule-import backend or live satellite ADS-B integration in the repository.

## Aircraft collection and pooling

The visible map selects one or more shared regions. The browser asks for regions sequentially, nearest first, so a failed region cannot erase successful ones:

| Region | Centre | Radius |
| --- | --- | --- |
| `north-sea` | 58.7, -0.5 | 250 NM |
| `uk-ireland` | 54.2, -5.8 | 250 NM |
| `south-uk` | 51.2, -1.5 | 250 NM |

For each region, `fetchRegionSnapshot()` requests airplanes.live directly from the browser and the Worker in parallel. The Worker asks every eligible source in parallel and returns separate `feeds[]` entries, preserving their source and provider timestamp. The top-level `ac` can be empty even when `feeds[]` contains aircraft; consumers must understand the pooled contract.

The browser validates each snapshot, normalises records, merges aircraft by hex and selects the freshest observed position. `keepIdentity()` preserves callsign/registration/type/operator fields omitted by another provider. Identity memory lasts 20 minutes. Unknown routes, departure times and destinations remain unknown.

Position age is calculated using the provider time minus `seen_pos`. Positions older than 45 seconds are removed. Display prediction is limited to 10 seconds, uses reported speed and track, and does not advance the observation timestamp or fabricate a measured trail. The UI separately filters category, operator and proximity.

Aircraft polling starts immediately when visible and waits at least five seconds **after the request finishes** before repeating. Hidden pages abort the current aircraft poll and stop that timer. Turnback history exists only while the app runs; it is not a flight-history archive.

## Cache boundaries and upstream usage

The Worker has an instance-local `Map` plus `caches.default`. Relevant successful-response TTLs are:

| Data | Worker TTL |
| --- | --- |
| Aircraft region | 5 seconds |
| Current weather / METAR | 5 minutes |
| Open-Meteo forecast, marine and elevation pass-through | 10 minutes |
| Mobile rigs | 30 minutes |
| Buoys | 15 minutes |
| Nearby vessels | 5 minutes |

The instance-local memory is not a global store. Cloudflare's programmatic [Cache API is local to a data centre](https://developers.cloudflare.com/workers/reference/how-the-cache-works/) and is not itself a global request/quota coordinator. Cloudflare also has a newer Workers Cache product; its dashboard state is not established by this repository. The repo config does not declare a Durable Object, KV, D1, R2, Cron or other shared collection/coordination binding.

`cached()` currently has no in-progress-request map. Several callers missing the cache together can each start the same upstream work. This was reproduced locally with mock fetches, without sending load to production. Provider cooldowns and adsb.lol's 40-second per-region reuse are also in Worker-local memory. Neither a cache TTL nor the browser timer establishes a global per-key upper bound.

The existing source comment that Cache API operations do nothing on workers.dev is not sufficient evidence of actual Cloudflare cache behaviour. Diagnose the observed deployment and headers rather than relying on that blanket statement.

## Weather and observations

`weatherFetch.ts` tries a recent memory result, the shared relay, direct Open-Meteo, then a saved raw response. Raw-response freshness is eight minutes; stale fallback is allowed up to twelve hours and has a stale notice. Duplicate in-browser weather requests are combined. A direct 429 creates a one-minute cooldown.

The Worker's Open-Meteo pass-through currently checks its host cooldown before checking the cache. A local simulation confirmed that a 429 for a different query blocks a valid cached forecast with 503. This is an existing defect, not intended cache behaviour.

`App.tsx` separately stores processed per-rig forecasts in localStorage for up to 48 hours and discards elapsed forecast hours on restore. This is different from the raw-response cache. Weather refresh currently runs on a ten-minute timer; do not assume every background task uses visibility-aware aircraft polling.

The model IDs are `ukmo_seamless`, `icon_seamless`, `ecmwf_ifs025`, `gfs_seamless` and `gem_seamless`. Marine fields are separate. Missing model fields can be filled from another real model with source/missing-data annotations. Consensus excludes models with required gaps. A seven-day request does not guarantee every field from every model has 168 values.

Cloud ceiling and deck-height wind include derived calculations. Pitch, roll, inclination and SHR are estimates from waves/swell, not vessel HMS measurements. A red estimated deck does not by itself become an official operating status. METAR/TAF and nearby buoy/platform observations are separate measured inputs with their own locations and timestamps.

The model route check samples the selected model along the direct track and 18 NM dog-leg alternatives, with a coarse-grid fallback that does not claim detailed detour clearance. Lightning risk is forecast-derived; optional actual lightning strikes use a separate WebSocket subscription.

The configured wind/sea/cloud thresholds and HCA categories are code assumptions with cited comments and tests. This audit checks software behaviour, not operator-specific approval or a full independent validation of the underlying standards. The SAR transfer branch also has its own 250 ft cloud threshold and assumed cruise speeds; it is not a single shared limits engine.

## AIS and buoys

`/api/rigs` obtains BarentsWatch positions for registry MMSIs and briefly listens to AISStream for missing rigs. Fresh timestamps are displayed, but no maximum age is enforced for returned rig fixes, and missing timestamps can be replaced by request time. The frontend applies returned coordinates in memory. It does not persist those live AIS fixes for offline reload.

`/api/vessels` searches around a selected installation and returns inferred roles from vessel names/type codes. It does not confirm which ERRV is assigned to a rig. The two providers use different geographic rectangles; the UI's "none in 10 NM" wording is stronger than the backend's scan and error reporting support.

`/api/buoys` parses NOAA NDBC's latest observations within UK/North Sea bounds. The 24-name lookup improves labels; it is not a guarantee of 24 active stations. The browser picks up to three nearby observations within six hours and 150 NM. Observe each station's actual fields: some report wind or pressure without waves.

## PWA and sharing

Vite's PWA plugin precaches the application shell and caches map tiles/fonts. Forecast persistence is handled separately as described above. Cached shell availability does not imply live radar, a full offline basemap or a preloaded forecast.

Shared links accept rig IDs/codes and optional `gust`, `wave`, `ceil`, `hdg`, `pr`, `inc`, `shr` and `daylight` parameters. Restrictions/favourites live on the browser, not a server account. PNG cards are drawn on a 1080-pixel-wide canvas; native sharing or download depends on browser support and loaded forecast summaries.
