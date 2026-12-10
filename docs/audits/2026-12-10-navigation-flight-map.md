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
Final CI, deployment and public verification will be appended.

These are software and interface checks, not operational or regulatory
validation of the weather rules, deck-motion model or aircraft completeness.
