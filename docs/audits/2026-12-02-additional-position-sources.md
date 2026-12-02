# Additional coverage sources, 2 December 2026

## Scope and result

The user asked for sources beyond the networks already investigated, with no
paid subscriptions or overages. This is a research record, not an integration
or proof that a missing aircraft is available from another provider. Preserve
the earlier daytime [ULR91X comparison](2026-12-02-fr24-comparison.md); no new
night-time coverage census was attempted.

Operator-authorised satellite sharing is a speculative partnership possibility,
not a verified available free source. The user challenged the earlier ranking
of Bristow as our strongest lead, and that description was withdrawn: no
independent-tracker programme was found. Airframes is a different technical
channel worth checking for relevant
aircraft before considering receiver changes. Avinor has a working, explicitly
free helicopter movement feed, but it does not supply aircraft coordinates.

## Bristow Global Tracking: speculative partnership, no tracker programme found

[Bristow's official description](https://www.bristowgroup.com/flight-status/satellite-flight-tracking)
confirms that Bristow GT displays its aircraft using satellite tracking and
is available to clients through their regional account manager. This is
operator flight following, rather than another volunteer ADS-B aggregator.

Inference: an authorised subset could help with Bristow aircraft beyond shore
receiver coverage. No public API, free ChopperCheck entitlement, or permission
to cache/republish was established. Client login access would not establish
those rights. This does not prove coverage for OHS's ULR91X or other operators.
An existing offshore client's aviation/logistics contact is the practical route
to ask about a no-cost, operator-approved subset. No contact was made and no
secured system was accessed.

## Airframes: ACARS and other datalink positions, unproven for these helicopters

The [platform documentation](https://docs.airframes.io/docs/platform/) describes
positions decoded from ACARS, ADS-C and other location-bearing messages over
VHF, HF and satellite datalinks. It explicitly says Airframes does not ingest
ADS-B. Our existing 1090 MHz contribution is therefore not itself a qualifying
Airframes datalink feed.

The [planned pricing](https://docs.airframes.io/api/pricing/) describes free
personal/non-commercial feeder access after seven days, at 60 requests/minute,
but labels the offering under development. The
[authentication page](https://docs.airframes.io/api/authentication/) requires
requesting a key. The [licensing page](https://docs.airframes.io/api/licensing/)
also says terms are being finalised and restricts bulk redistribution beyond
the access tier. The indexed [API terms](https://app.airframes.io/terms/api)
dated 26 November additionally restrict raw-data redistribution and competing
products without agreement; opening that route returned a generic app shell.

No relevant S92/H175 position was verified. Do not assume that operator-private
satellite tracking is decoded by this network or that every helicopter has
ACARS/ADS-C. Establish actual reports for G-MCSN/G-CGYW and written permission
for the shared public map before acquiring hardware, feeding, or integrating.

## SafeSky: complementary network, restrictive public-buffer terms

The [traffic API introduction](https://docs.safesky.app/books/safesky-public-api-for-traffic/page/1-introduction)
describes ADS-B, FLARM and other ground signals alongside pilot-app positions
and partner integrations. This is potentially complementary, but UK/Norwegian
offshore coverage and the known missing aircraft have not been verified.

The [data-use policy](https://public-api.safesky.app/public/api-policy.html)
requires a written agreement; free permission is discretionary for specified
non-profit purposes. It restricts storage beyond instant use and combining
user data with other data. Our pooled ten-minute buffer is not automatically
permitted. The [API authentication guide](https://docs.safesky.app/books/safesky-public-api-for-traffic/page/2-authentication)
directs key requests to sales. A free sandbox is not free production coverage.
Treat as a conditional partnership lead, not a ready-to-add free source.

## Avinor: verified free Norwegian helicopter movements, not positions

[Official documentation and terms](https://partner.avinor.no/en/services/flight-data/)
permit free reuse with visible linked attribution, recommend server caching
and three-minute refreshes, and document `serviceType=E` to include helicopters
alongside airline movements.

Two bounded unauthenticated requests at approximately **18:38:49 UTC** succeeded:

| Airport | HTTP | All returned movement rows | Example helicopter entry |
| --- | --- | --- | --- |
| Stavanger, SVG | 200 | 187 | HKS311, scheduled departure 06:15 UTC, status D at 07:35 UTC |
| Bergen, BGO | 200 | 243 | HKS942, scheduled departure 06:15 UTC, status D at 06:10 UTC |

Requests used `/XmlFeed/v1.0?airport=SVG&TimeFrom=12&TimeTo=3&serviceType=E`
and the same parameters for BGO on `https://asrv.avinor.no`. Counts include
airlines, not just helicopters; separate arrival/departure rows are not unique
aircraft. Responses included HKS and NOR identifiers. Observed fields were
schedule/status times, direction, airport/via codes, gate and related board
metadata, without latitude/longitude. Destination codes need official lookup;
do not infer a rig assignment. This is a useful Norwegian board extension,
not a solution to the missing measured track. No production change was made.

The local diagnostic receipt is
`tmp/2026-12-02-avinor-source-research.json` (ignored scratch data).

## Lower-priority and duplicate leads

- [Plane.watch](https://www.plane.watch/about/) describes an Australian community
  network originating in Perth. Its inspected pages did not establish a public
  redistribution entitlement or relevant North Sea reception. Open-source
  software alone does not establish access to its live data.
- [Offshore Data Atlas](https://offshoredataatlas.com/tools/heli-tracker/) now
  explicitly identifies adsb.lol as its position source. Its public helicopter
  endpoint therefore is not evidence of an independent new reception network.
  Its retained/estimated markers should not be counted as new measurements.

## Decision and next evidence needed

Prioritise proof of relevant positions over another feeder installation.
Operator satellite tracking is physically relevant, but no independent public
tracker access or no-cost sharing offer was found; do not count it as an
available source. Airframes needs an aircraft-specific capability check and suitable permission.
Avinor is a concrete free board-data opportunity. SafeSky needs a specifically
compatible no-cost agreement. No new source has yet been shown to fill the
recorded ULR91X position gap. No account, feeder, paid plan, email or deployment
was created by this research.

## FR24 contributor perks as a comparison tool

The user identified a separate benefit of contributing to FR24: premium access
for manual comparison rather than API ingestion. FR24's
[current contributor page](https://www.flightradar24.com/add-coverage) confirms
a complimentary Contributor plan while feeding, now renamed from its former
feeder/Business-labelled benefit. Its listed tools include longer flight and
aircraft history/playback, saved filters and additional flight details. These
could help revisit daytime gaps instead of requiring a night-time reproduction.
The page explicitly excludes API access; the perk supplies no ChopperCheck
buffer licence or new positions for our website.

The [activation guidance](https://support.fr24.com/support/solutions/articles/3000115332-complimentary-contributor-plan-when-sharing-data)
says a Free account upgrades when contributions arrive, using the receiver's
account email. It says not to start a paid trial or buy a subscription. An
existing paid subscription is not automatically cancelled by upgrading to the
Contributor plan. No FR24 account, installation, payment, cancellation or
coordinate sharing was performed during this research. Before any setup,
check whether an existing FR24 feeder/account is already present and preserve
the current readsb decoder and other feeds.
