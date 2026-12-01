# AeroDataBox free feeder access

The user authorised trying AeroDataBox and then explicitly required zero
spending. This report separates the account, contribution, earned credit,
API position availability and public website integration. None implies the
others are working.

## Free-only boundary

The user completed sign-up/email verification and supplied a signed-in
screenshot. The correct signed-in account was subsequently observed in the
browser. **Subscription & Billing** showed **No active subscription**, along
with a free data-contribution option. No paid plan was selected, no payment
details were entered and no chargeable overage arrangement was enabled.
The account's **My Receivers** page initially showed **No receivers yet**.

The [provider guide](https://aerodatabox.com/feed) says that contributed
positions may be converted into API credits without an active subscription.
The minimum conversion is 500 credits; the actual conversion rate is shown
in the receiver dashboard and is not a guaranteed monthly allowance. A new
station may take up to 15 minutes to become claimable. Zero credit must leave
API collection off, rather than trigger a subscription or another paid route.

## Prepared contribution

`scripts/pi/choppercheck-aerodatabox-feed.service` uses the existing readsb
binary in a separate unprivileged network process, reading loopback Beast and
sending reduced, UUID-tagged observations to the documented feeder endpoint.
It does not replace/restart the decoder, change other contributions, enable
forwarded MLAT, scan precise antenna coordinates, install MLAT or add an
automatic vendor updater. A dedicated persistent UUID belongs in the private
receiver configuration, not the repository.

Initially the temporary Pi key was still revoked and a key-only connection was
rejected. The user subsequently restored the same PC-restricted authorisation.
The service was then installed as an enabled user unit after checking the local
decoder, existing feeds and absence of forwarded MLAT. `systemd-analyze --user
verify` passed. At **20:58:33 UTC**, the new process had established connections
to both loopback Beast and the provider, with 2,212 bytes sent and acknowledged
and zero service restarts. The local decoder had two recently heard aircraft
with recent positions and a snapshot age of 0.62 seconds. The private UUID
directory/file modes were checked as 0700/0600; lingering remained enabled.

The first account assignment attempt returned **No unassigned receiver with
this ID was found**. The page also explicitly permits up to 15 minutes for new
station recognition. This is not proof that the contribution is broken or that
the station has been claimed. Final server recognition, received positions,
credit eligibility and temporary-key cleanup must be recorded in the release
follow-up. A connected socket alone is not server-ingestion evidence.

## API suitability

The inspected [direct OpenAPI contract](https://doc.aerodatabox.com/docs/openapi-direct-v1.json)
is version **1.15.4.0**. Targeted flight lookup supports callsign, registration
and ICAO24; flight and airport-board requests offer `withLocation=true`.
`location` is optional and includes its own `reportedAtUtc`. Flight status
`lastUpdatedUtc` explicitly excludes location updates and cannot date a
position. No whole-region aircraft-position endpoint is documented in this
contract. This may suit bounded targeted/airport requests rather than a new
five-second regional radar feed, subject to actual coverage and earned credit.

A single normal browser flight search for the user's missing G-CGYW example
returned to an empty result area without an explicit no-data or error message.
That UI observation is inconclusive; it does not prove the aircraft is absent
from the underlying API. No authenticated API query or public buffer change
has been made at this stage. Do not claim additional helicopter coverage.

Before any public integration, check the actual response fields, original
position ages, applicable [public application/caching terms](https://aerodatabox.com/terms)
and request budget. Do not expose a competing data API or assume earned credit
grants unrestricted redistribution. Any API credential must stay private.

## Follow-up

Finish the receiver contribution and claim it in **My Receivers**. Check online
status and credited position count, then the conversion dialog's actual rate
and eligibility. Only evaluate paid-unit endpoints after earned credits are
available and the account remains unsubscribed. Keep a fixed small request
budget, stop on 429 or insufficient credits and never add payment details.
The guide initially stated a 500-credit minimum, but the actual account's
conversion dialog subsequently required **100 credits**, with zero convertible
credits and a disabled Convert button. Use the live account requirement rather
than the guide's older figure. Leave the contribution accumulating naturally.

The user's adsb.lol upgrade is separately planned for review on 15 December;
its reported qualifying period and station entitlement must be verified then.

Local TypeScript, lint, all 122 normal tests, build and documentation
link/private-detail checks passed. No app or relay source is changed by this
setup. The release PR records subsequent CI, account and cleanup results.

Release follow-up: [PR #36](https://github.com/onemadpunk/choppercheck/pull/36)
merged and passed CI/Pages publication. At approximately 21:13 UTC the station
was successfully assigned and the account showed 1/1 Feeding, initially 15
received positions and later 25, with zero convertible credits. No active
subscription or API activation was added. Two duplicate temporary SSH setup
authorisations were removed; a key-only retry was denied. These observations
establish ingestion, not a credit earning rate or extra offshore positions.
