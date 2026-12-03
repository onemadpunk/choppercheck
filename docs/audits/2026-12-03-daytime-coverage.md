# Daytime FR24 comparison and alternative-source check, 3 December 2026

Baseline: `ac0fcb3`. The user asked to continue the Contributor-history
investigation, then noted that morning flights were starting. The investigation
switched to paired live checks at approximately **08:06–08:10 UTC**. No provider
subscription, feeder configuration, API budget or production code was changed.
The missing-position problem remains open.

## Live paired observations

| Aircraft | FR24 public UI | Free feeds and ChopperCheck | Result |
| --- | --- | --- | --- |
| HKS430 / LN-OQG / 478610 / S92 | Terrestrial ADS-B; 08:06 UTC, 1,450 ft barometric altitude, 120 kt, 59.51967 / 4.06906 | At 08:07:02 UTC, airplanes.live returned a roughly 4-second-old position; adsb.fi, adsb.lol and the North Sea relay had no matching record. Actual site search subsequently showed one fresh airborne airplanes.live report, displayed age 10 seconds | Matched through the browser's direct source even though absent from the relay snapshot |
| HKS16A / G-EMEK / 4071d0 / EC75 | Terrestrial ADS-B; 08:07 UTC, 450 ft barometric altitude, 156 kt, 59.4917 / 0.9245. Later displayed changed coordinates and telemetry through 08:09 | Two probes, at 08:07:43–44 and 08:09:48 UTC, returned HTTP 200 with no matching aircraft in airplanes.live, adsb.fi, adsb.lol or the North Sea relay. Actual site search with Loaded coverage showed no fresh or retained match | A continuing displayed offshore segment missing from the checked app inputs |

The [sanitised receipt](2026-12-03-daytime-coverage.json) records links,
coordinates, timestamps, source-specific matches, local input hashes and
limitations. This is a selected two-aircraft check, not a census, a coverage
percentage or proof of every aircraft's availability. FR24's last receiver
timestamp and the exact receiver were not verified; visible movement alone
does not establish the age of every underlying observation.

For HKS16A, FR24 later displayed **75 ft barometric / 725 ft GPS altitude at
158 kt**, then **0 ft barometric / 625 ft GPS altitude at 157 kt**, with changing
coordinates. Zero numeric barometric altitude is not an explicit ground flag
or proof of a landing. No rig assignment, destination or operational task is
inferred from this track.

The missing HKS16A position is **64.7 NM** from the North Sea query centre,
inside its 250 NM radius. An offline hypothetical fresh EC75 report at that
location passes the production helicopter classifier. It was never inserted
into the site. Together with the raw source checks, this supports missing
input rather than a demonstrated map-boundary or helicopter-type filter bug.

The second relay snapshot included FlyItalyADSB, ADSBHub and adsb.fi, with
60, 72 and 59 aircraft rows respectively; these are neither unique aircraft
counts nor helicopter counts. It marked airplanes.live and adsb.lol unavailable.
Direct home-network requests to those two providers succeeded, but neither
returned HKS16A. The browser's successful HKS430 match shows why a relay-only
comparison would be misleading. The site also displayed its incomplete-source
warning during this check.

## Airframes: tested against the actual missing aircraft

The [official web-app guide](https://docs.airframes.io/docs/using-airframes/)
describes archive searches by registration and ICAO hex. Public browser searches,
without an account, returned:

| Query | Selected window | Displayed result |
| --- | --- | --- |
| `tail:G-EMEK` | Last 24 hours | 0 messages matched |
| `hex:4071d0` | Last 7 days | 0 messages matched |
| `tail:G-MCSN` | Last 7 days | 0 messages matched |

These searches did not supply a position for today's HKS16A or yesterday's
ULR91X. They do not prove that these helicopters lack datalink equipment or
that the network can never hear them. A combined OR search briefly displayed
unrelated airline traffic despite aircraft-specific badges; that result was
excluded. The individual queries produced explicit filtered zero-result states.

The [API licensing page](https://docs.airframes.io/api/licensing/) still labels
terms under development and requires arrangements for redistribution beyond
the access tier. The previously recorded stricter app API terms remain
unresolved. There is no measured coverage benefit or confirmed public-buffer
permission supporting an integration or receiver purchase here.

## Contributor history and free archives

FR24's [ULR91X playback](https://www.flightradar24.com/data/playback/42d006b1)
was accessible with the free Contributor account. It displayed 2 December,
07:02 departure and 10:21 arrival, grouped as ABZ to ABZ. That grouping does
not exclude intermediate offshore stops. Both documented browser export
methods stalled; no CSV was obtained or used. Contributor access remains a
manual comparison tool, not permission to populate ChopperCheck with FR24 data.

[ADSB.lol's official archive guide](https://www.adsb.lol/docs/open-data/historical)
offers daily ODbL-licensed traces. A single-aircraft request for G-MCSN using
the [tar1090 trace path format](https://github.com/wiedehopf/tar1090/blob/master/html/script.js)
returned HTTP 403. This is an access limitation, not a negative coverage
finding. No multi-gigabyte whole-sky archive was downloaded. An archive trace,
if obtained later, also would not by itself establish live API availability
at the original comparison time.

[ClickHouse's ADS-B visualizer](https://github.com/ClickHouse/adsb.exposed)
documents community history and an airplanes.live feed, plus limited
ADS-B Exchange historical samples. This is a possible analysis aid, not an
established independent free live source for the public buffer. It was not
integrated or counted as a coverage improvement.

## Outcome and handover

- The free Contributor benefit works for viewing history. Exports could not
  be completed through the browser tools.
- Morning traffic confirms both a successful ChopperCheck match and another
  missing offshore aircraft. No evidence supports declaring coverage parity.
- Airframes failed the aircraft-specific usefulness check in these windows.
  No new source was shown both to contain the missing position and permit
  free public redistribution, so no speculative integration was deployed.
- The [earlier source assessment](2026-12-02-additional-position-sources.md)
  remains applicable: ADSB IQ public-display permission is pending; Avinor
  supplies movements rather than positions; operator satellite sharing is
  speculative. Do not revive OpenSky website collection or start paid plans.
- The next useful comparison should follow a known missing aircraft while
  airborne and test a genuinely different, authorised source. Higher quotas
  on the same reception network alone do not establish a coverage gain.

Validation consisted of live paired source/UI checks, an offline production
classifier check and review of this documentation. No application code changed;
the full build/test/deployment pipeline was not rerun for this evidence update.
