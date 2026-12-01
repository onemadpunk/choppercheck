# ADSBHub and OpenSky shared-buffer integration

The user requested immediate integration after receiver access was verified.
This extends the existing multi-source collector; it does not replace FlyItaly,
the other existing feeds, or the browser's direct airplanes.live path.

## Data path

One enabled Pi user service reads ADSBHub's aggregate on its authorised home IP,
polls OpenSky every 120 seconds and uploads signed batches every ten seconds.
Visitors read the existing five-second regional cache. Provider requests and
OpenSky credits do not multiply with visitor count. The Pi continues collecting
when browsers are closed. The verified standard allowance is 4,000 credits/day;
the broad four-credit query schedules at most 2,880/day, including restart-safe
reservation and rate-limit waits. No enhanced allowance is assumed.

The existing FlightPool object verifies Ed25519 signatures and bounded,
recent, nonduplicate payloads. Only its public verifier is in the repository.
The signing key and OpenSky OAuth credential stay in private Pi files. One
latest supplemental batch is stored separately from existing provider state;
failed uploads/storage writes do not disable those other feeds. A ten-second
upload cadence adds at most 8,640 scheduled writes/day, excluding restarts and
manual checks, to the existing storage usage. No paid-plan change is made.

The same configured region circles filter the additional data. Each source stays
separate, credited and dated. The client still selects the freshest position by
hex, keeps identity, expires live positions at 45 seconds and keeps separate
fixed-position last-seen helicopter reports for at most ten minutes.

## Accuracy protections

- SBS identity and velocity messages never renew a position timestamp. Invalid
  short identifiers and absent/invalid position times are discarded.
- OpenSky uses `time_position`, never `last_contact`, to date position. Nulls
  stay absent and metres/metres-per-second are converted to feet/knots/fpm.
- Fresh envelopes do not refresh old positions. The same applies through cache
  reads, Durable Object restarts, collector outages and replay rejection.
- A callsign can select a cached ADSBDB aircraft lookup; it cannot itself classify
  an aircraft as rotary. Existing source metadata also fills omitted identity.
  When the client restores a known type, it restores rotary classification too,
  so a thinner but fresher feed does not hide a known helicopter.
- Unknown type can remain unknown. Source fusion does not create offshore
  reception, prove a destination or landing, or guarantee FR24 parity.

The initial [access comparison](2026-12-01-feeder-access.json) did not establish
an additional missing offshore helicopter. Live verification must separately
record actual new-source feeds and positions after rollout.

## Verification and release

Local TypeScript, hook-order lint, all 118 TypeScript tests (including a Python
collector test wrapper), four Python normalisation/budget tests and production
build passed. New tests cover signature/body tampering, stale envelopes,
identifier/field validation, replay rejection, persistent age across restart and
outage, regional pooling and isolation of a supplemental storage failure.

A real Pi-signed bounded sample was accepted by native local workerd/SQLite
storage: the North Sea response contained 68 ADSBHub and 79 OpenSky positions.
Every returned position reconstructed its exact original timestamp; this was an
age-preservation check, not a claim those older sample positions were live.
No provider credential was placed in the Worker or browser.

The receiver script and service were copied and syntax/unit-verified before
enabling ongoing collection. Phone/desktop smoke, CI, deployment and actual live
results are recorded in the [PR #32 release follow-up](https://github.com/onemadpunk/choppercheck/pull/32).
Do not infer production activation merely from this implementation report.

Operational paths, private configuration, key rotation, status and rollback are
in [the receiver guide](../../scripts/pi/README.md#shared-website-collector).

## Released and checked live

PR #32 is merged at `891041a`. [CI](https://github.com/onemadpunk/choppercheck/actions/runs/46655637706), [relay](https://github.com/onemadpunk/choppercheck/actions/runs/46656152874) and [Pages](https://github.com/onemadpunk/choppercheck/actions/runs/46656152808) succeeded. The collector is enabled and its uploads return success. The [live receipt](2026-12-01-supplemental-release.json) records both sources in all four regions, two healthy samples, standard-credit pacing and the current browser bundle. The desktop flight list displayed 19 fresh helicopters with no page errors/overflow. No unique additional recognised fresh helicopter was established in these relay-only samples; the existing direct browser source is separate.

The follow-up lookup selection includes Norwegian NOR callsigns seen in production, with BNO/LTR also eligible for metadata lookup. A fifth Python case verifies returned type enrichment and that an unknown result cannot become a helicopter merely from its callsign. Source-position freshness and the collection/upload schedule are unchanged.
