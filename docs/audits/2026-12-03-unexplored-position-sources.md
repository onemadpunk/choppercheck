# Wider position-source search, 3 December 2026

Later evidence: the [11:51–11:54 adsb.win follow-up](2026-12-03-adsbwin-coverage-followup.md)
found a current HKS38N position absent from the checked existing inputs.
That positive map observation updates this earlier search's coverage result.
API access to the same observation and free public-buffer rights remain unverified.

Baseline: `e3c9710`. The user asked to search unexplored ways of obtaining the
offshore helicopter positions missing from ChopperCheck. Zero cost remains a
requirement. This review covers additional receiver networks, feeder exchanges,
limited free APIs, datalink/electronic-conspicuity networks and surveillance
services. It is a broad search, not proof that every possible source has been
exhausted. No provider was contacted, account created, agreement accepted,
software installed or production integration changed.

## What the search established

**No additional source demonstrated the needed coverage in these checks.**
1090MHz UK and ADSBItalia offer concrete additional data-access routes, but
neither was shown to contain the specific missing flight, and neither has
granted ChopperCheck public-buffer permission. Their published offers are
recorded for reference, not recommendations to install or apply immediately.

The user explicitly clarified during this search that a feed has no value
if it does not add the needed coverage. Demonstrate relevant missing positions
first; assess quotas and integration permission only after that usefulness
check. More feeder clients or API accounts are not a coverage result.

PlaneTrack publishes a small free API tier with non-commercial reuse rights,
but restricts feed redistribution. Wingbits has a free participant API offer,
but eligibility with our existing hardware and website reuse is unresolved.
Other leads have explicit limitations or remain unverified. No new source
passed both the observed-position and free-public-display requirements.

## Current-aircraft comparison

The public FR24 map showed **HKS38N / G-EMEH / 407F56 / EC75**, northeast of
Shetland, labelled **Terrestrial ADS-B**:

| FR24 clock, UTC | Displayed coordinates | Barometric altitude | Ground speed |
| --- | --- | --- | --- |
| 11:17 | 60.91388, 0.84017 | 3,675 ft | 133 kt |
| 11:19 | 60.84284, 0.77777 | 3,675 ft | 134 kt |
| 11:20 | 60.80809, 0.74726 | 3,675 ft | 136 kt |
| 11:24 | 60.68211, 0.63730 | 3,675 ft | 131 kt |

Reference: [FR24 flight](https://www.flightradar24.com/HKS38N/42d4540d).
Its last receiver timestamp and exact receiver were not verified. Changing
displayed telemetry is not proof of the freshness of every underlying message.
No FR24 positions were inserted into ChopperCheck.

| Check during approximately 11:18–11:25 UTC | Observed result | Limit of the finding |
| --- | --- | --- |
| Existing airplanes.live, adsb.fi, adsb.lol and North Sea relay | Two targeted probe rounds returned HTTP 200 with no matching aircraft | North Sea region, not an all-region census; within the configured region |
| AvioADSB anonymous multi-hex lookup at 11:18:20 | HTTP 200, empty `ac` array for 407f56, 4071d0 and 407356 | Only HKS38N was concurrently verified moving on FR24; no claim that the other two should have been flying then |
| ADSBItalia public map, all-aircraft list with viewport restriction off | Hex/registration searches found no G-EMEH match; explicit no-aircraft result | Map observation, not an authenticated API comparison |
| Wingbits public map registration search | 407F56, labelled `Track ended 2h ago` | Older track metadata is not a current position and does not establish reception of this offshore segment |
| PlaneTrack public map registration search | G-EMEH profile under `AIRCRAFT (NOT AIRBORNE)` | No current mapped position established; the label does not independently prove it was on the ground |
| 1090MHz UK public tar1090 hex search | Selected target with no callsign, position, altitude, last-position or last-seen values | tar1090 can create an empty selected-aircraft panel for a requested hex; this is not a received Mode S observation |
| Freedar Nexus, loaded-aircraft list searched by registration then callsign | Zero list matches; page displayed `Data: 1090MHz UK` attribution | Attribution establishes at least one source, not an exclusive source or equality with its upstream map |
| RadarVirtuel public search | Search/Enter did not expose a conclusive target result | Inconclusive UI check, not evidence of absence |

The [receipt](2026-12-03-unexplored-position-sources.json) preserves the probe
times, raw-input hashes, selected public-UI observations and uncertainty.
These selected checks do not rank overall coverage across networks.

## Additional feeds and access conditions

| Source | Published offer / evidence | Relevance and remaining condition |
| --- | --- | --- |
| **1090MHz UK** | [Sharing guide](https://1090mhz.uk/sharing.php): send local observations, receive an aggregated AVR/Beast feed, CLI and advanced feeds. [Peering guide](https://1090mhz.uk/peering.php) documents an active-contributor return stream | Existing readsb/Pi is compatible. UK/near-Europe focus. [Terms](https://1090mhz.uk/legal.php) require written permission to publish/redistribute. Confirm no-cost public display, cache and any peer-source restrictions. HKS38N was not positioned in the map check |
| **ADSBItalia** | [Data services](https://www.adsbitalia.it/data-access/): explicitly free non-commercial REST API for active feeders, developers and universities, with hex/callsign/type/radius lookups | A genuine application route, distinct from FlyItalyADSB. Requested key/quota and public-buffer permission not granted. The request form prohibits unauthorised redistribution. Its raw, ADS-C and other streaming offers are paid and outside scope. Map check did not locate HKS38N |
| **PlaneTrack** | [API docs](https://planetrack.ai/docs.html): 2,000 free credits/month, no card; compatible aircraft lookups cost one credit. [API rights](https://planetrack.ai/api-terms.html): free personal/non-commercial keep/build rights with attribution, but no bulk/raw feed redistribution | Limited targeted diagnostic possibility, not continuous full-map polling: 2,000 one-credit pulls/month averages one every 21.6 minutes over 30 days. `/v1/live` costs ten credits. The published free tier was not activated. The current target was listed as not airborne; public JSON buffer permission needs clarification |
| **Wingbits** | [13 November changelog](https://feedback.wingbits.com/changelog/updates-for-october-23rd-greater-november-13th-2026): eligible station owners can claim 30,000 requests/month without a card | This is a participant offer, not its ordinary card-required trial. [Current hardware guide](https://docs.wingbits.com/get-started/hardware-needed) lists specialised purchased receivers; do not assume the existing Pi qualifies. Public-display permission is not established. Current target search returned an old ended track |
| **RadarVirtuel / ADS-B NETWORK SAS** | [Contributor guide](https://radarvirtuel.com/contribute) accepts existing receivers; [home page](https://radarvirtuel.com/) lists API access under Pro while advertising free contributor features | Contributor wording is not explicit free API/public-buffer entitlement. [Legal notice](https://radarvirtuel.com/mentions-legales.html) marks traffic data proprietary/internal-use and requires written permission for publication. Do not start its time-limited Pro trial. Target lookup inconclusive |
| **Freedar UK** | [Official site](https://freedar.uk/) offers free viewing and links to the working Nexus map | Map explicitly credited 1090MHz UK during the check. No documented free redistribution API was established. Do not confuse unrelated financial-document site freedar.ca with this provider. Target list searches returned zero |
| **adsb.win / Radixwave** | [Privacy/licence page](https://adsb.win/privacy-license) describes free non-commercial API use, but expressly distinguishes partner data with display-only rights | The same page says the currently merged API still includes restricted partner positions and the display-only restriction applies until separation. Not a ready public-buffer source. No key/account acquired or restriction bypassed |
| **mlat.uk** | [Event API](https://www.mlat.uk/api) includes free feeder Pro access, but explicitly supplies events only, never live tracking positions | Not a position-feed solution. [Acceptable use](https://www.mlat.uk/acceptable-use) restricts scraping/redistribution. A map may show a position without offering it for integration |
| **SDRmap** | [Official project](https://sdrmap.org/) and [repository](https://github.com/sdrmap/docs) describe an independent non-commercial aircraft/ship/radiosonde network | Additional technical network, but North Sea reception, a supported data-export interface and public reuse permission were not established. Non-commercial operation or software availability alone is not a data licence |
| **HPRadar** | Listed in the [ADSB.im aggregator directory](https://adsb.im/home) at skylink.hpradar.com | Official linked page could not be retrieved in this review. Coverage, current availability, price and reuse all unresolved; not classified as absent or unusable |
| **AVDelphi** | Listed in the same [ADSB.im directory](https://adsb.im/home) | Official website could not be retrieved. No current free-access entitlement, relevant aircraft position or reuse terms established. Unresolved rather than ruled out |
| **adsb.aero** | Its [public API documentation](https://adsb.aero/api/docs) describes an unauthenticated historical trajectory API | History/geometry/time queries, not a documented live feed. Could aid retrospective analysis; data source, licence and archive recency need verification. No live coverage gain claimed |
| **Open Glider Network / FLARM / other beacons** | [Official wiki](https://wiki.glidernet.org/) describes FLARM, OGN trackers, PilotAware, ADS-L and compatible shared beacons. [Data rules](https://www.glidernet.org/ogn-data-usage/) allow ODbL use subject to DDB privacy choices and no redistribution older than 24 hours | Genuinely different, freely reusable data path where participating aircraft exist. No G-EMEH/G-EMEK/G-MCSN position or required equipment/integration on those aircraft was established. An aircraft-type filter supporting helicopters does not establish this fleet's presence. Treat partner beacons according to their source rules |
| **vdlIQ** | [Official API docs](https://vdliq.com/api/docs) expose recent messages by registration/hex, with contributor and slow free tiers | Datalink messages are not interchangeable with an ADS-B position feed. A 1090 MHz contribution is not an active datalink contribution. No useful target message or new public permission was established; shares infrastructure with ADSB IQ, whose website permission remains pending |
| **AirLabs** | [Official flights docs](https://www.airlabs.co/docs/flights) offer hex/registration/bounding-box queries through an account key | No aircraft-specific North Sea benefit, sustainable no-cost budget or suitable public-buffer licence established. Its demo is a comparison surface, not authorisation to copy its backend. No account or subscription created |
| **Aviationstack** | [Current pricing](https://aviationstack.com/pricing): free personal/non-commercial tier, 100 requests/month | Small diagnostic allowance, not a shared frequently updated position feed. Helicopter completeness unverified; a schedule record need not include a live position. No account, overage or subscription enabled |
| **Plane Finder** | [Official API pricing/FAQ](https://api.planefinder.net/pricing) explicitly says neither app subscribers nor receiver hosters receive free API access | Ordinary feeder perks do not supply a free site feed. No special no-cost agreement found or requested |
| **RealADSB** | [Developer news](https://www.realadsb.com/news.html) describes using airplanes.live; [Exchange adapter](https://www.realadsb.com/exchange.html) uses paid personal API access | Software/client adapters to other providers, not an established new independent North Sea receiver network |
| **FreeFlight / pooled wrappers** | [Project description](https://github.com/Ethos6/free-flight-api) describes pooling community feeds and OpenSky | Aggregation software is not an additional receiving network or a waiver of upstream terms. Do not reintroduce OpenSky through another proxy. No wrapper deployed |

## Satellite and official-surveillance avenues

- [Spire Aviation](https://spire.com/aviation/) advertises satellite and
  terrestrial coverage and free samples. A sample is not a standing no-cost
  live feed or public redistribution licence; none was established here.
- [Aireon ALERT's official guide](https://aireonalert.com/wp-content/themes/aireonalert/aireon-alert-user-guide.pdf)
  describes a free emergency aircraft-location service for specified aviation
  and rescue organisations. It is not a routine public-map feed. Do not
  request emergency data for normal crew-change tracking.
- [Aireon's Avinor announcement](https://aireon.com/aireon-and-avinor-air-navigation-services-announce-utilization-of-space-based-ads-b-for-helicopter-surveillance-in-the-north-sea/)
  establishes an actual helicopter-surveillance use of satellite ADS-B. It
  does not establish a free public-data endpoint. Avinor's movement XML feed
  remains a separate, free schedule/status source without positions.
- NATS's historical North Sea WAM documentation confirms that offshore
  surveillance infrastructure exists; it is not evidence of a current free
  NATS-to-public tracker feed. No such endpoint was found. Airports/rigs having
  surveillance is different from publishing it for reuse.
- Existing regional receivers that feed a closed network could voluntarily
  contribute their own independently received observations to an open source.
  That is a receiver-owner agreement/recruitment route, not access obtained
  by installing more clients on the Alloway Pi. No specific FR24 receiver
  owner or private station location was identified and nobody was contacted.

The finding is **no demonstrated free satellite ADS-B source suitable for this
site in this review**, not a proof that free satellite-derived information can
never exist. OGN partner beacons, ACARS/ADS-C messages and satellite ADS-B are
different data paths and must not be described as equivalent.

## Next decisions

1. Park the tested networks as coverage-unproven for this use case. A later
   positive observation of a missing aircraft could reopen a candidate; a
   published free API or contributor benefit alone should not do so.
2. For an untested source, seek a current target position through its public
   display or a permitted diagnostic before creating an account or feeder.
   An inaccessible UI remains unresolved, not a coverage improvement.
3. Only after a useful position is demonstrated, establish a no-cost licence
   for one collector, regional caching up to ten minutes, public map display,
   attribution and combining sources. Account for raw-feed restrictions on
   PlaneTrack/1090MHz UK/ADSBItalia and OGN privacy/age constraints.
4. Keep unresolved smaller networks in the inventory. Do not claim the search
   is exhaustive or turn an inaccessible page into a negative coverage result.

The [earlier source review](2026-12-02-additional-position-sources.md) and
[morning paired checks](2026-12-03-daytime-coverage.md) remain the baseline
for sources already considered. No new position source was integrated, paid
plan selected or Pi access requested. Research/receipt review replaces full
application tests for this documentation-only change.
