# Map installation filters and shared interface polish, 4 December 2026

Baseline: main `60edaa6`, deployed application `5b4073a`. This is the first
bounded interface tidy-up, keeping the current dark/cyan identity and the
existing weather workflow. Publication evidence is recorded below.

## Agreed design scope

The user wants a more professional, organised version of the current site,
with existing features retained. Avoid copying FR24, imposing separate user
roles, or replacing the weather experience. Offshore passengers, service
engineers working across companies, Coastguard helicopter pilots and marine
weather users all use the service. Favourites can span multiple companies;
choosing today's location must not replace a person's saved collection.

## Changes

- Both Crew and existing map views offer **Favourites / All / Companies**.
  Companies supports multiple choices and uses the existing offshore
  installation metadata. Shore organisations and helicopter operators are
  not included in this list. The UI displays `bp` as **BP** without changing
  source metadata or claiming a new ownership validation.
- The selected mode and company list are stored in
  `choppercheck_map_installations_v1`. Returning to All or Favourites keeps
  the company choices for next time. Unavailable storage uses page memory;
  malformed preferences safely default to All. No new account is required.
- Airports, SAR bases, hospital helipads and custom reference points stay
  available as context. An explicitly selected installation stays visible
  outside a company/favourites filter, with an explanatory note. This is a
  selection exception, not a claim that it belongs to those companies.
- Existing single-rig focus remains available and retains its old selected
  location/shore-base behaviour. The new controls identify when it is on;
  choosing a display mode explicitly exits focus. Existing directory
  operator choices continue to provide a map shortcut. The new map controls
  do not modify aircraft-category/operator or weather settings.
- An intentionally empty favourites list now survives reload. Previously
  an empty saved array silently restored the example/default favourites.
  Explicit shared-rig links keep their existing auto-save behaviour.
- Screen-space label placement prioritises the selected location and saved
  places, suppressing names that would overlap. All matching location
  symbols remain selectable, with hover/focus tooltips. Names appear as
  space permits from zoom 7; the selected location remains labelled.
- Crew Today/Flights/Rigs and map now use one shared bottom navigation
  component, with consistent icons, active states, spacing and safe-area
  handling. Shared header/filter styling preserves the existing identity.
  Weather layers, models, limits, calculations and detailed controls are unchanged.
  The desktop coordinate/spot-weather strip is spaced above the Crew feed
  summary so both remain readable and usable.

## Verification

Six new tests cover cross-company favourites, multiple companies and shore
context, explicit selection exceptions, empty selections, focus behaviour,
malformed stored preferences and priority-based label collision avoidance.

The extended local Crew smoke uses intercepted synthetic aircraft, schedule
and weather responses. It checks multi-company choice/reload, favourites,
retained company choices, unaffected aircraft markers, keyboard dismissal,
320px control widths and full-width options, existing focus and empty-list
persistence, dense Forties labels, existing schedules, gap estimates and
weather/restriction access on phone and desktop.

Local validation passed: TypeScript, hook-order lint, **172 tests**, the
production/PWA build, **18 Crew checks each on phone and desktop**, and the
existing phone/desktop normal smoke. The final 320px dropdown and dense
Forties screenshots were visually inspected; the layout checks additionally
require every filter button to fit, the options to fill the panel width and
the rendered installation labels to have no overlapping rectangles. Existing
Vite configuration/chunk-size warnings remain; no dependency or build-setting
change is included.

The first narrow-phone visual inspection caught a native-details/grid layout
problem despite the initial functional checks passing. The options now use
a labelled disclosure button and a full-width normal-flow list. A separate
smoke-fixture correction reselects the page-local known destination after
the newly added reload, before the existing gap-estimate checks.

Provider requests, credentials, free allowances and Pi software are unchanged.
Local fixture checks establish UI behaviour, not additional helicopter coverage
or factual/operational validation of directory metadata or weather limits.

## Release

[PR #48](https://github.com/onemadpunk/choppercheck/pull/48) merged as
`52896ce6b51066a53fa804df212e04458bf8cc06` after the
[Checks run](https://github.com/onemadpunk/choppercheck/actions/runs/47401825383)
passed. The [Pages deployment](https://github.com/onemadpunk/choppercheck/actions/runs/47402392617)
completed successfully at 18:55 UTC on 4 December, including its own checks
and phone/desktop smoke. No Worker deployment or Pi change was needed.

The actual public Chrome page was then reloaded. At 18:56–18:57 UTC it showed
Favourites / All / Companies, accepted BP and EnQuest together, retained those
choices after reload, switched to Favourites independently, and opened the
existing full Glen Lyon weather panel including the calendar, restrictions,
model comparison, estimated deck motion and SAR reference. All installations
was restored before leaving the updated map open. Existing favourites were
not replaced or cleared. The map and expanded filter were visually inspected.

The [sanitised release receipt](2026-12-04-map-filters-release.json) separates
local fixture checks from public-browser evidence. This confirms the first
UI release; it does not claim more aircraft coverage, validate operational
weather limits or complete a full-site visual overhaul.

## Post-release browser preference correction

The user subsequently reported that the root address showed Crew Today
instead of the familiar map layout. Inspection confirmed that the existing
`?new=1` preview link writes `choppercheck_new_look=1` in local storage;
the release QA visit had therefore changed the shared browser's preference.
The release did not change this initializer or the global site default.

The agent-created preview tab was closed so reopening it could not repeat
the preference change. The user's existing tab was opened with `?new=0`,
then navigated back to the plain root address. The original map/sidebar,
region shortcuts, weather dock and new installation filters were visibly
present. No feature was rolled back and no application code changed.
`AGENTS.md` now requires isolated or restored browser preferences during QA.
