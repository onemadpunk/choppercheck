# ChopperCheck

ChopperCheck is a live offshore helicopter tracker and weather outlook at [choppercheck.com](https://choppercheck.com), maintained in [onemadpunk/choppercheck](https://github.com/onemadpunk/choppercheck). It covers UK and Norwegian offshore waters, West of Shetland, shore bases and SAR locations.

The project combines previous AI Studio and Claude work. The working application and Git history are the implementation record; older conversations and feature descriptions contain claims that have since changed.

## Start here

| Document | Purpose |
| --- | --- |
| [Handover](docs/HANDOVER.md) | Product intent, previous work, merged versus pending changes, and where to resume |
| [Architecture](docs/ARCHITECTURE.md) | Frontend, relay, pooling, caching, forecasts and observations |
| [Operations](docs/OPERATIONS.md) | Local setup, deployments, credentials, Pi feeding and fault checks |
| [Feature status](docs/FEATURES.md) | What is implemented, what was tested, and what remains unverified |
| [Navigation plan](docs/NAVIGATION.md) | Shared logo, header, destinations, return paths and map controls |
| [30 November 2026 audit](docs/audits/2026-11-30.md) | Test results, live evidence and the ordered issue list |
| [Factual review](docs/audits/2026-11-30-factual-review.md) | Source comparisons, verified corrections and remaining evidence gaps |
| [Pooling repair](docs/audits/2026-11-30-pooling-fix.md) | Global collector, cache fixes, validation and deployment considerations |
| [Relay setup](relay/README.md) | Worker setup and GitHub secret names |

## Current baseline

Audited on **30 November 2026**, against main commit `e79221da9b1607c939f7a34e4d9cc589959d88c1`.

- The latest site and relay deployments succeeded. The audited local build's JS/CSS asset names matched the live HTML.
- TypeScript, the hook-order lint check, all **86** normal tests, the build, and phone/desktop crash smoke checks passed.
- Live aircraft display and some multi-source pooling work, but source availability varies. The relay's adsb.fi and airplanes.live requests returned 403; adsb.lol alternated between 429 and successful replies.
- Fresh browser sessions could not load atmospheric forecasts: the relay returned 503 and the direct Open-Meteo fallback returned 429. Marine and METAR observations were available.
- Individual ceiling, pitch/roll, inclination and SHR restriction edits are discarded unless another recognised restriction is already set. This was reproduced in the live UI.
- The five-second aircraft cache reuses completed responses but does not combine concurrent cache misses or enforce a global upstream quota. A local mocked 100-request cold-cache check made 100 FlyItaly calls; a warm-cache check made zero.
- [Claude PR #27](https://github.com/onemadpunk/choppercheck/pull/27) remains open and unmerged. Its proposed SAR, rescue-location and first-visit changes are not part of this baseline.

See the audit before treating any feature as fully verified. The initial documentation commit recorded these issues without repairing them.

The subsequent [repair](docs/audits/2026-11-30-pooling-fix.md) implements a shared SQLite Durable Object collector, cache fixes and verified directory corrections. The baseline above remains a historical observation, not the status of that later implementation. Its tests and deployment verification are separate.

## Crew view and subsequent repairs

The [crew dashboard report](docs/audits/2026-11-30-crew-dashboard.md) describes the subsequent implementation and its release checks. Open **Crew view** from the existing header, or use [`?new=1`](https://choppercheck.com/?new=1). It adds Today, Flights, Map and Rigs navigation, integrated public Bristow/OHS boards, and separately labelled retained helicopter reports. The existing Pro view remains available. Central Norway is a fourth query region; this is a geographic query improvement, not a guarantee of receiver coverage.

## Published flight boards

For the rig outlook, use the visible **7-day weather** action beside the
selected rig. The week is first in weather, with all seven day cards visible
together on phones. The desktop location picker is also available directly
outside Tools. See the [access correction](docs/audits/2026-12-05-direct-weather.md).

The Pro header's **Tools** groups location/region selection, feed details,
alerts, view switching, compass, GPS and installation. The flight panel has
labelled aircraft/operator filters and keyboard report buttons. See the
[flight-panel report](docs/audits/2026-12-05-flight-panels.md) for release checks.

Published flight information is available under **Flights → Flight boards**
in Crew view and the Pro flight panel. It combines separate Sumburgh airport
movements and supported operator boards, with source links, date, search and
distinct scheduled/estimated/actual fields. See the
[airport-board release report](docs/audits/2026-12-02-airport-boards.md) for
verified sources and remaining limits; these boards do not supply aircraft
positions or confirmed flight-to-rig assignments. The subsequent
[board-matching change](docs/audits/2026-12-03-offshore-budget-board-matching.md)
associates exact, current flight identifiers with published routes and keeps
any short coverage-gap estimate separate from measured traffic.

## My journey

**Flights → My journey**, in Crew and Pro, keeps up to six selected published
flights or manually entered connections on this browser. A direct helicopter
trip can be one leg; a fixed-wing trip via Sumburgh can be entered separately.
Current callsign matches use loaded aircraft reports; they do not confirm
which leg is being flown or a through connection. See the
[journey report](docs/audits/2026-12-05-journey-view.md) for checks and limitations.

## Run locally

Requires Node.js and Python 3. The production build generates the shared,
attributed aircraft directory; see the [operations guide](docs/OPERATIONS.md#aircraft-identity-directory)
for its weekly refresh and checked correction records.

```sh
npm install
npm run dev
```

Vite serves the app on port 3000. `/live-api` is proxied to the production relay, so local development can still make real upstream requests. Browser geolocation, notifications and sharing depend on browser support and permissions.

## Checks

```sh
npm run check
npm run lint
npm test
npm run build
npx playwright install chromium
npm run smoke:crew
npm run smoke
```

The existing smoke script supports `CHROMIUM_PATH` if Chrome/Chromium is already installed. `npm run lint` currently checks React hook order only. `npm test` runs `tests/*.test.ts`; it does **not** include the older `scripts/live-radar.test.ts`, which has three stale-fixture failures.

Repeatable diagnostic commands, their scope and expected failures are in [Operations](docs/OPERATIONS.md#repeat-the-audit). Audit scripts do not modify the live service. Their browser sessions use disposable preferences.

## Data handling

The [tracking-gap display](docs/audits/2026-12-05-tracking-gaps.md) adds
separate faded estimates through two minutes for eligible helicopters.
These overlays never renew observations or extend live counts/alerts.
Their own Estimates switch is remembered in the browser.

Aircraft reports retain their source and observation time. The browser pools replies by aircraft hex, takes the freshest position, preserves previously known identity, removes positions from the live set after 45 seconds, and predicts at most 10 seconds of movement. Helicopter reports can remain for ten minutes in a separate last-seen list and optional fixed-position map layer; they are excluded from live alerts and ETAs. Forecasts, estimated deck motion, measured METAR/buoy observations and operator schedules are different inputs; see [Architecture](docs/ARCHITECTURE.md).

API keys belong in server-side secrets. Do not commit keys, SSH credentials, receiver UUIDs, private receiver addresses or exact home antenna coordinates. The public aircraft-data notice and app metadata describe the current implementation; provider terms and actual availability still need separate checks.
