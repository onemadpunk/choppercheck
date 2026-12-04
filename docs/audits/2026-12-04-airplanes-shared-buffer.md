# Airplanes.live shared-buffer preparation, 4 December 2026

Baseline: main `f704ee4`, after the Radixwave Pi release. The user asked for
shared Airplanes.live collection so visitors do not multiply provider requests.
This change is **prepared and tested, not activated in production**.

## Live evidence and provider enquiry

The Pi's outward Airplanes feeder and existing shared collector were active.
The documented `https://api.airplanes.live/feed-status` returned HTTP 200 from
the Pi: one Beast connection, one MLAT connection and nonzero received traffic.
One North Sea point lookup returned HTTP 200 and 86 aircraft at provider time
12:54:05 UTC. No quota, rate-limit or Retry-After header was supplied. Working
feeder access does not establish a numeric entitlement or coverage improvement.

The current [official API documentation](https://airplanes.live/api-docs/)
describes these endpoints, labels its licence proprietary and links the
[Terms of Use](https://airplanes.live/terms-of-use/). Those terms, dated
10 August 2025, require written permission for systematic collection. The
[FAQ](https://airplanes.live/faq/) explains nonexclusive contributions but
does not state a numeric API budget or public-cache permission. Older third-party
allowance claims are not treated as current primary evidence.

With the user's explicit approval, an email was sent from their Gmail to
`contact@airplanes.live`, subject **ChopperCheck — free feeder API allowance
and shared map cache**. Gmail returned a SENT-labelled confirmation. It asks
for the free contributor allowance/rate limit, regional collection through
the feeder connection, attributed public display and ten-minute caching.
It specifies no paid access, adverts, donations, subscriptions or historical
sales. No reply or permission is inferred. Do not send a duplicate enquiry.

## Prepared change

`AirplanesShared` uses the existing global Durable Object and signed Pi upload.
Public reads register short-lived regional demand and read stored aircraft.
Only authenticated uploads receive a fixed-path, 45-second, one-time query job.
The Pi checks its existing outward feeder is active and needs no API key.
Worker/cloud collection for this source is skipped when shared mode is enabled.

There is no assumed numeric allowance. All three Worker settings must be
provided after confirmation: `AIRPLANES_SHARED_PERMISSION`,
`AIRPLANES_DAILY_REQUEST_LIMIT` and `AIRPLANES_MIN_INTERVAL_SECONDS`.
They are unset in the checked-in configuration. Synthetic test allowances
are not provider entitlements. The scheduler supports a confirmed UTC daily
request allowance; different provider terms require adapting it.

All regions and visitors share one durable counter, a 10% reserve, minimum
interval and pacing across the remaining day. Reservations persist before job
delivery. Failed/lost jobs retain their charge, and jobs are not redelivered
after restart. Retry-After survives midnight. No job is issued in the final
minute of a day. Active regions rotate by previous attempt; demand expires
after two minutes without viewers. Unknown limits, missing permission and
storage failure prevent jobs. These controls do not cover unrelated API
clients using the same home IP.

Original snapshot/position times, explicit ground status and missing values
are preserved. Allowlisted fields are sanitised on both Pi and Worker.
Optional oversized results cannot stop ADSBHub, adsb.fi or Radixwave uploads.
The existing 45-second live and ten-minute retained-report rules still apply.

The browser cutover is `VITE_AIRPLANES_TRANSPORT=pi` (GitHub variable
`AIRPLANES_TRANSPORT`). That build reads only the relay, with no direct
Airplanes fallback during outages. The flag is **not set in production**;
the current direct path remains until the replacement is permitted,
budgeted and demonstrated. No live usage or coverage improvement is claimed.

## Validation and activation

- TypeScript, hook-order lint and all **170** normal tests passed.
- All **18** Python tests passed locally and in a separate Pi staging directory.
- Mocked 100-viewer checks produced one durable job and no direct browser calls
  in shared mode. Authentication, restart, quotas, regional fairness, midnight,
  Retry-After, stale positions and bounded requests are covered.
- The shared-mode build passed Crew and normal phone/desktop checks. Crew
  fixtures recorded zero direct Airplanes requests. CI checks both modes.
- Wrangler 4.169.1 validated the Worker bundle/bindings without deployment.

The Pi staging directory is `~/.local/share/choppercheck-feeders/airplanes-stage-20261204`.
The installed collector was neither replaced nor restarted and still has
SHA-256 `89a47d4ccab1ad54b082d23d8c5e24d293502e2d8b9cfff3e8fd8afd1ad1d117`.
No credential, account, paid tier or payment method was created.
The existing receiver, outward Airplanes feeder and shared collector remained
active, with an `ok` upload 7.7 seconds before the final check. Temporary setup
SSH access was removed afterwards; a new key-only login was denied.

After the provider answers: record the permission and actual free allowance;
adapt the budget if needed; deploy the Worker; install the tested Pi script
with a new backup; configure confirmed limits. Verify fresh shared Airplanes
reports alongside other sources before building the browser with the `pi`
flag. Refresh cached clients and verify their network requests. Keep
Radixwave's independent state, budget and expiry. Do not call per-visitor
collection fixed until that cutover is live.
