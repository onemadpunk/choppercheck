# Journey view and flight-panel tidy-up — 5 December 2026

This continues the requested improvements after PR #53. It adds an optional
journey tab alongside the existing aircraft and schedule tabs in Crew and Pro;
the original map, weather, favourites, pinned aircraft and opening layout stay
available. No new provider, paid plan or relay policy is added.

## What the view establishes

Save a specific public board row, then add a fixed-wing or other connection if
needed. A direct helicopter trip needs only one leg. Up to six legs can be
reordered or removed; manual entries can be edited. The plan persists under
`choppercheck_journey_v1` on this browser. There is no account sync, automatic
connection, booking/check-in status or whole-plan upload. Existing aircraft
selection may still use the app's normal individual dossier lookups.

Published selections retain the source/base/date/row and original retrieval
time. A source row alone does not establish helicopter versus fixed wing.
Known route codes are made readable only when all stops resolve; unknown text
is retained. Scheduled, estimated and actual times stay separate and in the
source's published time convention. On Time does not imply actual departure.
Manual entries carry no invented source status or times.

Visible journey tabs reuse `fetchOperatorSchedule` and the existing two-minute
browser/shared collector cache, grouped by source/base/date. Only supported
dates within two days are refreshed. Hidden tabs stop schedule polling; manual
connections create no schedule queries. Failed refreshes do not renew stored
timestamps. Current association needs a board no older than five minutes;
saved status/times expire after fifteen minutes. Route changes, missing or
ambiguous rows are labelled. Cancelled/completed and other-day entries cannot
associate a current aircraft.

Association uses today's exact dated callsign among already loaded reports;
short published operator numbers additionally require the scoped known
operator prefix. Full identifiers can match contracted fixed-wing services
without assuming the board publisher is the aircraft operator. Newest state
per hex wins before identity filtering; ground wins ties. Fallback registration/
hex identifiers, future observations, reports older than ten minutes and
ambiguous multiple aircraft do not produce a match. No association confirms a
passenger flight, current flown leg or rig destination.

Ground reports open the existing dossier as ground context. Its geometric
heading inference and speed-based arrival/transit estimates are suppressed on
the ground. An explicitly opened report stays on the map even when excluded
by the selected traffic filter; closing it restores that filter's visible set
without changing the saved control. Weather opens for the existing selected
location, not an inferred journey stop.

Official boards and all existing offshore resource links remain in an
expandable group on the flight panel, reducing its permanent header height.

## Verification and release

Eight new unit cases cover storage validation, deduplication/cap, ordering,
source freshness/ambiguity/route changes, exact and scoped identifiers,
fixed-wing services, dates/cancellation/completion, ground transitions and
observation-time reuse. `smoke:journey` uses synthetic schedules and reports in
isolated 390-, 320- and 1366-pixel contexts. It checks adding, saving, editing,
ordering, reload persistence, duplicate prevention, explicit report selection
through a helicopter filter, ground dossier labels, cancellation updates,
weather/home-rig preservation, Pro parity and official links. No fixture traffic
reaches upstream providers. These checks validate software behaviour, not actual
connections, receiver coverage or operational accuracy.

Local TypeScript, hook-order lint, all 217 unit tests and production build pass.
The journey smoke passes 15 checks at each of the three widths. Existing Crew
(18 phone/desktop), weather, aircraft (8 phone/desktop), tracking (10 at all
three widths) and whole-site phone/desktop checks pass. Reviewed journey
screenshots preserve the existing colours and clear per-leg hierarchy.
The build retains the existing Vite config/chunk-size warnings.

Release results will be recorded after publication. The user’s browser and its
saved layout are not used for tests. No Worker deployment is needed for this
frontend change.
