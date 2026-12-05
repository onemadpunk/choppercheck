# Pro flight panels and header — 5 December 2026

Continues the authorised gradual polish after journey PR #54. Baseline main
`b420fff`, deployed application `078b130`. The existing dark/cyan style, Crew
opening choice, weather workflow, map layers and data policies are preserved.

## Changes

The Pro header keeps the brand, active location, Crew shortcut and desktop
region shortcuts readable. Secondary controls are grouped in **Tools**:
location and region selectors, full aircraft-feed/source details, page alerts,
pinned aircraft shortcut, Simple/Pro switch, compass, GPS and installation.
Previously the location selector was unavailable at phone widths and region
shortcuts were desktop-only; both are now available through this disclosure.
Existing desktop region buttons, mobile compass/navigation and saved-location
shortcuts remain. The view switch describes its action rather than only the
current state. Location/region selection keeps its existing home-rig effects;
merely opening Tools changes no preference.
The phone header omits the decorative online badge for space, but preserves
the visible offline warning. Tools and the flight panel retain feed state.

The native disclosure closes on Escape, outside pointer input, select changes
and action buttons. Escape and select changes return focus to its summary.
Its scrolling panel stays inside the viewport above map controls and below
modal dialogs, reserving space for bottom navigation. No role-style menu is
imposed on ordinary select/button controls.

The saved-locations strip has its own horizontal scroll area. On narrower map
views a compact aircraft selector, page-alert state and feed summary remain
visible instead of being pushed past the saved locations. In the narrow
Flights panel the duplicate quick-filter row is hidden: the panel's selectors
are visible and page alerts/feed details remain in Tools. Wide layouts retain
their quick category buttons. Counts/coverage state stay distinct from any
claim of complete receiver coverage; full source names remain in Tools,
credits and individual dossiers.

Pro flight filters now use two labelled selectors for aircraft category and
helicopter operator, search, filtered counts and Clear filters. The underlying
predicates and category meanings are unchanged. Counts include explicit partial,
unavailable and connecting labels. Changing these controls updates the same
map/category state; no destination or rig assignment is inferred.

Aircraft rows separate callsign, model and registration/operator for easier
scanning. Model and registration/operator text can truncate within narrow rows
with full text in titles; the existing dossier remains the detailed view.
Each row has a keyboard-operable report button, with a separate pin button.
Missing fields, original report age, telemetry and turnback context are retained.
The zero-ground-report section is shorter in Pro only. Populated ground cards,
their general-context warning, source times and expansion are unchanged.

## Verification and scope

`smoke:panels` intercepts all non-local requests and uses three synthetic
aircraft. It checks 320/390/768/1366/1920-pixel widths, including shorter phone
heights: menu bounds/layering, Escape/focus/outside dismissal, location/region
selection, filtering/search/reset/shared category state, pin independence,
keyboard report opening, compass/install access and both view switches.
An offline event must still display the header warning at every width.
Existing workflow smokes still cover Crew, weather, aircraft, tracking and
journey behaviour. No new unit tests mirror styling or native select rendering.

An early browser check caught the Tools panel appearing below map controls
after opening an aircraft; the Pro header stacking level was corrected before
release. A harness outside-click target was also corrected because its original
target was inside the open panel, and existing modal labels were used.

Local TypeScript, hook-order lint, all 217 tests and production build pass.
The new panel smoke passes 16 checks at each of five viewport sizes, including
the offline warning. Existing Crew (18 phone/desktop), weather, aircraft
(8 phone/desktop), tracking (10 at three sizes), journey (15 at three sizes)
and whole-site phone/desktop smokes pass. Screenshots at phone and desktop
widths were inspected. Existing Vite config/chunk-size warnings remain.
PR #55 is merged as `e5f051c`; CI and Pages completed successfully. The
[release receipt](2026-12-05-flight-panels-release.json) records the runs and
verification. At 23:09 UTC the public bundle `index-BibzLxWd.js` matched the
local build. An isolated phone browser verified Tools controls/bounds/Escape,
aircraft/operator/search filtering and clear reset, and keyboard opening of
the real RYR4315 report. The panel displayed 14 airborne cards, no ground
reports and explicit partial coverage. That sample does not establish full
coverage or helicopter reception. No page errors or horizontal overflow were
observed; the home rig remained Glen Lyon. Phone screenshots were inspected.
The screenshot also rendered GXSAS / G-XSAS, Airbus Helicopters H145 and
Gama Aviation. This is a visible identity/report observation; no paired-feed,
FR24 or position-accuracy comparison was performed during this UI canary.
The disposable context was closed without using the user's browser/profile.
This frontend change adds no provider, paid plan, feed polling, quota changes,
Pi changes, aircraft observations or forecast calculations. Software/display
checks do not establish operational accuracy or close missing-aircraft coverage.

The user subsequently reported a usability regression: the seven-day rig
outlook required extra navigation and was harder to discover. The
[direct-weather correction](2026-12-05-direct-weather.md) records the repair
and action/viewport checks missing from the original acceptance criteria.
