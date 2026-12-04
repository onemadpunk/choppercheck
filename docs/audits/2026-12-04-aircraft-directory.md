# Shared aircraft directory and photo lookup repair, 4 December 2026

Baseline main `043c76e`, live app `ba36c6b`. The user authorised the free
directory/correction/photo-fallback implementation after the
[read-only G-XSAS investigation](2026-12-04-aircraft-identity-gaps.md).

## Implementation

- `scripts/build-aircraft-directory.py` downloads the original Mictronics
  ODC-By export at an exact upstream commit, checks its licence/size/count,
  and produces versioned three-hex-prefix JSON files plus a manifest and full
  licence. It uses Python 3's standard library. No archive paths are extracted
  and no upstream script is executed. Only registration, type code and model
  description are retained; no positions, owner addresses or photographs.
- The first snapshot has **457,338 identities in 977 shards**, approximately
  15.7 MB uncompressed in total. Source revision:
  `7c36a184453d0d51757eba311dd49f8ce17bf358`, dated 29 November 2026.
  Archive SHA-256: `b12de011c5b6d50745d0cb029a23c12019b884ee7cb7587c8d0eacab38110f54`.
  A real generated-shard check found 400DC2 / G-SASC / BE20 as expected.
- Generated files live under ignored `public/aircraft-directory/` and ship as
  static Pages assets. They are not added to the JS bundle or service-worker
  precache (the built precache still has 15 entries). Selecting an aircraft
  loads the manifest and only its shard. All visitors use the same hosted
  snapshot rather than querying Mictronics individually.
- A weekly Monday 05:23 UTC Pages schedule refreshes the snapshot. Other
  builds reuse a complete local snapshot under seven days old; clean CI builds
  download once. A source/licence/schema/build failure prevents publication,
  leaving the existing deployed site in place. The source date is displayed;
  a weekly build does not imply the upstream database changed that week.
- `aircraftCorrections.ts` adds the specifically checked 4082A1 / G-XSAS /
  EC45 / H145 / Gama Aviation record, with evidence links, check date and
  4 June 2027 expiry. It contains no copied photograph or flight assignment.
  The original photographer's caption corroborates airframe/operator; the
  user's aircraft screenshot and independent receiver log corroborate the
  hex/registration. Neighbouring hexes are never inferred.
- References fill gaps after live-feed identity pooling. Conflicting reported
  registration/type takes priority; source, fields and check date remain
  separate. Reference enrichment never renews a position, edits a trail,
  establishes an origin/destination or changes telemetry. Community references
  loaded for a selected aircraft can fill later map/list polls in that browser.
- Category A7 now has an honest helicopter/model-unavailable fallback.
  Generic EC45 decoding no longer assumes the D3 variant, and an explicit
  reference model description takes precedence over that generic label.
- `aircraftDossier.ts` retains ADSBDB registration/type fields and resolves
  identity before the registration-photo fallback. The hex photo lookup still
  starts in parallel. Aborted/old-card lookups do not replace another aircraft's
  visible dossier. Reference-only registrations do not repeatedly restart the
  lookup on live polls; a resolved-registration cache alias avoids duplicate
  work when the same registration subsequently arrives from a feed.
- Image absence, lookup failure and broken image loading produce explicit
  availability text. Successful thumbnails retain their original link and
  photographer credit. ADSBDB backup photos are labelled Airport-Data via
  ADSBDB rather than incorrectly attributed to Planespotters. Registered owner
  and published callsign airline remain distinct from the operator.

## Free access and limits

No paid API/plan/key, Pi change or Worker deployment is required. Mictronics
attribution/licence links appear on the dossier, derived map/list displays and
served snapshot. The static directory is shared hosting data, not a new live
position source or a guarantee of aircraft coverage/completeness.

Photo and remaining ADSBDB lookups still run only for the selected aircraft
in each browser; they are **not** newly globally pooled by a Durable Object.
They retain bounded timeouts and browser-session result reuse: 30 minutes for
successful photo results, five minutes for completed empty results and one
minute after incomplete/provider failures. Aborted work is not cached. Static
directory requests are same-origin, combined per shard within a browser and
reused for 24 hours, with a five-minute manifest refresh window. This does not
claim a globally enforced provider allowance for those existing photo APIs.

The checked sources still do not supply a permitted G-XSAS image. No JetPhotos
image was downloaded or republished; no photographer email was sent. A future
provider match or separately authorised photograph can populate the card.

## Verification and release

Eleven new unit cases cover unchanged observation data, identity conflicts,
correction validity, shared local shard reads, malformed/missing directories,
A7 fallback, metadata-to-photo sequencing, owner/operator separation,
abort/retry behaviour, partial-directory completion with separate source credit,
and correct backup-photo credit. The local 100-reader
case is mocked; no provider or production service was load-tested.

The isolated aircraft smoke covers checked G-XSAS with provider failures,
static-directory lookup and ODC-By credit, metadata-discovered registration
and successful photo, broken image handling, unknown A7 fallback, static-file
reuse and 320px overflow. It passed eight checks each on phone and desktop;
screenshots were inspected. All data/images in this smoke are fixtures.

Local TypeScript, hook-order lint, all **191 tests**, production build and
the new aircraft smoke passed. Existing Crew smoke (18 checks per viewport),
weather pixel smoke and normal phone/desktop site/weather smoke also passed.
Existing Vite configuration and bundle-size warnings remain. Release checks
passed. Released in [PR #51](https://github.com/onemadpunk/choppercheck/pull/51),
merge `e11350e`. Final [CI](https://github.com/onemadpunk/choppercheck/actions/runs/47435441908)
and [Pages](https://github.com/onemadpunk/choppercheck/actions/runs/47435945422)
both succeeded. At 22:16 UTC public HTTP verification found the new app's
G-XSAS record/availability labels, the 457,338-record manifest, a correct real
G-SASC shard entry, the licence and directory exclusion from PWA precache.
The [release receipt](2026-12-04-aircraft-directory-release.json) records the
assets, source revision and bounded check scope. The user's browser was not used.

## Separate live G-XSAS visibility check

While implementation was in progress, the user reported FR24 still showing
a flight absent from ChopperCheck. Assuming the same G-XSAS / 4082A1, bounded
checks at approximately 21:49 UTC returned no matching aircraft from direct
Airplanes.live or adsb.lol, nor from the actual North Sea and UK/Ireland relay
responses (FlyItaly, ADSBHub and adsb.fi). The FR24 page could not be read by
the web tool, so its latest position/report age was not independently verified.

The Radixwave public health report was active, last result successful,
404 reserved units of a 23,994-unit ceiling, and no job pending. Its North Sea
snapshot dated 21:27:21 UTC; Norway's was 21:47:36 UTC, with the next global
request slot at 21:57:36 UTC. The configured night interval is 600 seconds,
shared across areas. Older snapshots are correctly omitted from current
positions. This identifies a night refresh/idle-demand gap as well as missing
community reports; it does not prove Radixwave currently sees G-XSAS.

The user was asked whether accumulated unused quota should also be allowed
to fund faster night updates under the existing hard monthly cap. No position
budget policy has been changed as part of this identity implementation.
The user asked about impact/timing before selecting a policy. The explained
proposal was ten-second global reservations funded by unused released quota:
approximately 10 seconds for one active area or 20 seconds each for two,
plus transport/provider latency. It would reduce the accumulated surplus
available for later daytime bursts, retain the hard cap/reserve and fall back
to normal pacing once surplus runs low. This is a proposal, not a claim that
Radixwave supplies G-XSAS or a released night-policy change.

A further 22:04 UTC health check confirmed fresh Pi uploads and a successful
new North Sea snapshot dated 22:00:58 UTC (nine aircraft, 405 reservations).
This followed normal demand/lease handling after the old timer; no quota policy
was bypassed. The snapshot had already aged out of the live window before the
later check, so this did not establish whether G-XSAS was among its aircraft.
