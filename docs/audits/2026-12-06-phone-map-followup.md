# Phone map follow-up after user feedback

Baseline: main `9c3f923`, deployed application `eaacb88` / PR #57.
The user's subsequent phone screenshot already showed PR #57's slim filter
and paired buttons. This was not evidence of an old cached build: that repair
had not reclaimed enough map space. Passing layout checks did not establish
that the resulting map was spacious enough for the user.

## Changes

- Phone saved-location shortcuts, aircraft selector and page-alert toggle share
  one toolbar row. Saved locations retain their horizontal swipe strip and
  direct selection. Alerts use a labelled bell button with pressed state.
- Single-location focus is directly available as **This site**, alongside
  Favourites / All / Companies. It uses the existing focus state and persistence;
  choosing another installation filter still clears focus. Desktop retains its
  original focus button. A redundant focus instruction row is avoided on phones.
- The selected-location header keeps the visible **7-day weather** action and
  now carries compact Live / Partial / Paused / Sync feed text. Detailed feed
  state/provenance remains in Tools; live report counts remain in navigation.
- The duplicate weather shortcut beside the phone rig chip is removed. The
  chip still expands the rig details; header weather remains one direct action.
  Larger screens keep both shortcuts.
- Map controls use four paired rows rather than five. All previously visible
  controls remain visible with 44 px touch targets. Tracking controls retain
  their position above an open aircraft sheet. Company choices overlay the
  map controls while their dropdown is open, so options remain clickable.

Calculations, aircraft filters/pooling, source requests and quotas are unchanged.
No saved preferences are migrated or reset. The user's browser is not used.

## Acceptance and status

At 390×680, the map must start within 120 px of the page top, rather than the
previous 166 px, and retain at least 73% of viewport height. The installation
row remains at most 54 px; controls at most 192 px. Initial measured results:
map 506 px high (previously 458), installation row 52 px, controls 188 px
(previously 236). These are CSS pixels in an isolated phone-size browser.

Weather-access checks exercise one-tap focus/All, aircraft selection, alerts,
company dropdown, visible pointer targets, and direct header weather. All seven
day-card bottoms must be visible above the footer. A saved Arran / Goatfell
selection with Glen Lyon as its only favourite is checked through tab closure
and reopening, including retained focus, visible complete weather week and
one-tap Glen Lyon selection. No upstream traffic is used in those checks.

PR #58 merged as `93121de`. All 220 tests, normal checks, browser smokes,
CI `47676182713` and Pages `47676718538` succeeded. At 17:09 UTC on
6 December an isolated public check at 320/360/390×680 confirmed a map top
of 118.5 px, 505.5 px map height and 188 px controls, retained through tab
closure/reopening with Arran selected and Glen Lyon saved. Both real seven-day
weeks opened directly, with no page errors or horizontal overflow. See the
[dated receipt](2026-12-06-phone-map-followup-release.json). This is historical
evidence, not a claim about subsequent availability. A phone-size browser cannot substitute for the user's
assessment on their actual handset.
