# Site navigation and layout

This is one site with a shared frame, not separate Crew and Pro sites.
`SiteHeader.tsx` owns the logo, primary navigation and common tools on every
screen. `SimpleHome` supplies content only; it must not add its own brand,
header or navigation. The older `new` preference still selects the initial
workspace as before; it does not select a different logo or navigation system.

## Primary navigation

The order and labels are the same in Simple and Detailed presentation:

| Control | Destination or action |
| --- | --- |
| Map | Aircraft map and its current location reference |
| Flights | Aircraft reports, published flight boards and My journey |
| Rigs | Locations, saved favourites and location selection |
| Weather | Selected location's seven-day weather, with the week first |
| Today | Selected location's summary and shortcuts |
| Compass | Existing sky-compass overlay; closing it returns to the current page |

On desktop this navigation occupies the shared header. On phones it occupies
the same fixed bottom bar on every screen, with 44 px touch targets. The
current page is indicated with `aria-current`. Page content may have its own
forms and report tabs; those do not replace the primary navigation.

## Common header

- One helicopter mark and the name **ChopperCheck**, with the current location.
- **7-day weather** remains directly available on every page. Reopening it
  returns to the complete week rather than leaving the reader deep in details.
- A fixed context slot contains the aircraft filter on Map, and a prominent
  **Back to map** button on other pages. The return remains visible while the
  weather content scrolls. No one needs to interpret “Split Map + WX”.
- **Tools** stays in the same position. It contains location/region selection,
  Site view, feed details, alerts, pinning, GPS, installation and map controls.
  Desktop retains a direct location selector. Both presentations use the same
  tools; the menu does not change brand or move when changing page.

Site view changes presentation without navigating away. Weather's **Simple
weather / Detailed weather** choice affects that report only, not the site
header, navigation or current page. Selected location, saved favourites,
traffic filters, pinned report and saved journey are not cleared by navigation.

The existing in-page workspace state and shared rig query links are retained.
This change does not introduce new URL routes or claim browser-history routing.

## Map context

- Keep installation and aircraft filters distinct. Selecting a location is not
  evidence that an aircraft is going there.
- **Places / Flights only** controls the non-aircraft marker layers: airports,
  heliports, rigs, SAR/reference locations, rings, buoys, vessels and observed
  lightning markers. The basemap's own cartographic labels are not overlay
  markers and are not removed.
- In flights-only mode the location/filter boxes leave the map too. Location
  and weather remain in the shared header; the Places button restores the
  previous location-filter selection. The choice is remembered on that browser.
- Airborne aircraft, ground reports, retained reports and explicitly labelled
  movement estimates retain their original semantics and timestamps. Ground
  icons remain, with full status available on interaction rather than permanent
  wide labels in flights-only mode.
- **Hide map controls** is a separate Tools action. It hides interface boxes,
  not the location layers. A visible **Show controls** action restores them.

## Acceptance checks

`smoke:navigation` checks every primary page in both presentations at 320, 360,
390, 1366 and 1920 px widths. It compares logo markup, navigation order and
header-control rectangles between pages, returns from deeply scrolled weather,
and checks that flights-only removes place markers without removing aircraft.
The existing weather, journey, aircraft, panel and tracking checks remain
required. Use disposable browser contexts so saved user preferences are intact.
