# ADSB IQ feeder access

The user requested ADSB IQ setup after the ULR83J coverage investigation. This
adds a working receiver contribution and private API access, **not a website
data source**. ChopperCheck's current relay and browser sources are unchanged.

## Access and terms checked

The [API documentation](https://adsbiq.com/api/docs) offers contributor REST
access at one request per 20 seconds and WebSocket access, with an additional
fair-use daily budget. The budget was not quantified in the successful response
headers. A pre-install API query returned 403 requiring an active feeder;
the advertised trial should not be assumed to work without feeding.

The [terms](https://adsbiq.com/terms), version 2 effective 29 November 2026,
permit projects using API data but restrict systematic mirroring for
redistribution. They also prohibit republishing the entire aggregate without a
separate licence. Their applicability to ChopperCheck's shared regional buffer
needs provider clarification. The user approved a concrete request to the
provider's published support address; Gmail displayed **Message sent** from the
user-selected account. The request describes one regional backend query every
30 seconds, ten-minute maximum retention, public map display with attribution,
private credentials and the site's confirmed personal/non-commercial status.
No permission reply has been received or inferred.

Do not add ADSB IQ to the public ingest allowlist, collector, credits or source
list until that use is allowed. No scheduled API collector was installed.

## Receiver implementation

The official installer was downloaded for inspection, not executed. Both
`install.sh` and `feed.sh` were version 2.2, SHA-256
`a4f083eeed6e0533b2070a2c3a202250aa38910629ae3d015c285ea0b56c7616`.
Its relevant transport and registration settings were compared with the
[advanced setup](https://adsbiq.com/install/advanced). The contribution uses
the already-installed readsb binary in a separate unprivileged user service:
local Beast input, `beast_reduce_plus_out` to the documented host/port, 250 ms
reduction and a persistent private feeder UUID. It does not open the SDR or
restart/reconfigure the main receiver.

`adsbiq-access.py` registers the identity and signs five-minute heartbeats with
the returned HMAC key. Registration returned `status: ok`, an API token, HMAC
key and the matching UUID. Heartbeat verification requires both `status: ok`
and `hmac_verified: true`. The private directory was checked as mode 0700;
identity and credentials were mode 0600. No credentials or private receiver
identifiers are in this report. Precise coordinates were not scanned or shared:
registration uses the official installer's zero-valued unset-location sentinel.
ADSB IQ MLAT is not configured; this does not disable the existing MLAT clients.
No automatic vendor updater is installed.

The user services are enabled, with the existing user manager's `Linger=yes`.
The feed had zero restarts at the checks. The existing readsb, five previous
network feeders, OpenSky feeder, ADSBHub contribution and shared supplemental
collector remained active. An active service/API response is not proof of
unique contribution, full reception or additional website coverage.

## Bounded evaluation, 1 December

- At **18:00:18 UTC**, an IP-authenticated UK/Norway bounding-box request
  returned HTTP 200 and 100 aircraft, including two recognised helicopters.
  All returned positions were in the requested bounds. Exactly 100 rows makes
  this a potentially capped sample, not a complete regional inventory.
- At **18:02:23 UTC**, a separate documented 250 NM query centred at 60 N,
  1 W returned one aircraft, an A320, and no recognised helicopters. Its snapshot
  was about 1.83 seconds old at receipt. It did not contain ULR83J / 406683.
- A subsequent read of ChopperCheck's existing North Sea relay returned 48
  FlyItaly, 56 ADSBHub and 50 OpenSky records. This was a later sample with a
  different query circle, not a simultaneous like-for-like coverage measurement.

These checks establish functioning contributor access. They do **not** show
that ADSB IQ fills the missing offshore-helicopter gap. Raw provider samples
remain private evaluation files; none were injected into ChopperCheck or
published as an aircraft dataset. The helper's `probe` is manual, geographically
bounded, size-limited and persists a cooldown, including a provider 429 wait.

## Resume and rollback

Wait for the provider's answer about regional public caching and the daily
budget. If allowed, measure actual fresh positions against existing sources
before selecting a collection interval and extending the signed ingest schema.
Preserve original position times (`position_at`, or the documented source
snapshot time minus `seen_pos`); never replace them with fetch time.

The [receiver instructions](../../scripts/pi/README.md#adsb-iq-contribution-and-private-evaluation)
describe installation, private state, verification and rollback. Temporary
setup SSH access must be revoked after the final receiver checks; its actual
cleanup result belongs in the release follow-up.

At **18:05 UTC**, the installed final helper required and received confirmed
HMAC acceptance. Both new units were enabled, the feed had zero restarts,
lingering remained enabled, and all nine existing decoder/feeder/collector
services checked were active. The one temporary setup authorisation was then
removed while preserving other keys; a subsequent key-only login was denied.
The contribution and heartbeat continue independently of the setup connection.

TypeScript, lint, all **122** Node tests (including five new Python access
checks), the build, documentation links and the private-detail scan passed.
Tests cover persistent identity, credential-safe registration, preservation of
existing credentials on rejection, HMAC rejection and cooldown across calls.
The build retains the existing frontend bundle `index-H0AZboWJ.js`; these
receiver scripts do not change the site UI or relay. GitHub checks and merge
status are recorded in the accompanying PR.
