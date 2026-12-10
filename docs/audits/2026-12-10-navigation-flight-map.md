# Shared navigation, clear map and earlier flight display

Started from main `93121de` on 10 December 2026. The user reported inconsistent
logos/layouts, an unclear return from weather, slow aircraft loading and a
phone map crowded by location markers and long ground-report labels.

## Implementation

- A shared `SiteHeader` replaces the separate SimpleHome, Crew-map and Pro
  headers and navigation. See the [navigation plan](../NAVIGATION.md).
- Map / Flights / Rigs / Weather / Today / Compass keep the same order. Tools
  and the return-to-map context slot stay fixed across pages. The location's
  seven-day weather stays directly available. Weather detail is now a local
  presentation choice rather than changing the site presentation unexpectedly.
- Dashboard content remains, including published-board and journey shortcuts.
  Subsection intent is passed to the destination so a flight-board shortcut
  does not become a positions page when changing renderer.
- Places / Flights only detaches all non-aircraft marker groups, including
  selected-location symbols and their tooltips. Relevant context boxes also
  leave the map. The setting persists; restored places use the saved filter.
  Ground aircraft icons remain without permanent long status labels in this
  mode. The former box-hiding feature remains separately under Tools.
- Map framing measures the actual mobile aircraft sheet so its selected
  aircraft marker stays above it with the shared header.
- Traffic collection publishes the first valid source reply, then merges late
  sources and later regions. Source timestamps and missing-data handling stay
  unchanged. Every source/region is still requested, regions remain sequential,
  backoff is retained and hidden pages abort collection. The polling interval,
  provider quota policy, relay and paid/free guards are not changed.

The loading repair removes the browser's all-results gate; it does not make
slow providers faster, supply missing receiver coverage or validate predictions.

## Verification status

TypeScript, hook-order lint and all 223 tests pass, including three new
progressive-loading tests. These prove early delivery while a source is held
pending, full final pooling, unchanged observation time/request count, and no
late publication after cancellation. No upstream requests are used.

The new navigation smoke checks five screen sizes in both presentations. It
compares actual logo markup and control rectangles on all primary pages, tests
return from deeply scrolled weather, published-board intent, and persisted
flights-only display with aircraft still present. A held-relay phone case also
proves that the first direct-feed aircraft is drawn while the relay is pending.
All existing Crew, weather-signal, aircraft, tracking, journey, flight-panel,
weather-access and general phone/desktop smoke checks pass on the final build.
The phone clear-map and desktop weather screenshots were visually inspected.
PR [#59](https://github.com/onemadpunk/choppercheck/pull/59) merged as
`4303d7d7d2d9d37d14fe779ad253b8c2e455074c`.
[Checks](https://github.com/onemadpunk/choppercheck/actions/runs/48522616661)
and [Pages](https://github.com/onemadpunk/choppercheck/actions/runs/48523640271)
both succeeded.

At 10:24–10:25 UTC on 10 December, bounded public reads in disposable 360×680
Crew and 1366×900 Detailed contexts confirmed the shared logo/navigation and
stable header controls, return from deeply scrolled weather, flights-only
place removal/restoration and persistence after reload. All seven real forecast
cards were visible and unobscured in both contexts. There were no page errors
or horizontal overflow. Phone map height in the clear mode was 558.5 px, starting
65.5 px below the viewport top (browser chrome is outside this measurement).

The public bundle was `index-PJAs_0yt.js`, different from local
`index-BpFMuRdc.js`; this was not treated as a match. Release controls were
checked in the actual public bundle and UI, with the successful Pages run
linked to the checked merge. Direct-feed replies took 82–207 ms and relay
replies 1–412 ms in these contexts; those timings are a dated observation,
not a performance guarantee. The map retained 80 aircraft/estimate icons;
that count does not establish complete or fresh coverage.

See the [compact public receipt](2026-12-10-navigation-flight-map-release.json).
The verification script's first reload check reset its own Places preference;
the harness was corrected to initialise it only when absent, and the complete
public check then passed. No product change was needed for that setup issue.

These are software and interface checks, not operational or regulatory
validation of the weather rules, deck-motion model or aircraft completeness.
