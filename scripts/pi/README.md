# Receiver additions

These files support the existing readsb receiver; they do not replace its OS,
SDR configuration or other feeder services. Private receiver details and keys
belong on the receiver, not in this repository.

## Shared website collector

`collect-supplemental.py` reads ADSBHub's aggregate SBS stream,
fetches adsb.fi's full feeder snapshot at most once per 30 seconds,
and uploads signed regional snapshots to the relay every ten seconds. One
collector serves all website visitors. Provider calls do not depend on visitor
count. OpenSky API collection is removed: its later licensing reply declined
free public-website use, and the user requires zero cost. The separate
`opensky-feeder.service` contribution does not enable API collection or public
display. Existing private OAuth/budget files are unused by this collector.

adsb.fi uses `https://opendata.adsb.fi/api/v2/snapshot` from the contributing
receiver's network, with an active `adsbfi-feed.service` required. Its 30-second
reservation persists in `adsbfi-budget.json` before each request. HTTP 429 waits
at least 60 seconds and honours a longer numeric/date `Retry-After`; refused or
invalid requests back off 15 minutes. Replies are bounded to 32 MB and only
positions within 49–70°N, 12°W–20°E enter uploads. The full worldwide response is
not written to disk. Its millisecond `now` minus `seen_pos` dates each position;
`seen` cannot refresh it. Unknown position age is rejected. See the provider's
[feeder endpoint, limits and personal non-commercial terms](https://github.com/adsbfi/opendata/blob/main/README.md).
The site links and credits adsb.fi. Neither paid access nor a new subscription
is required; loss of entitlement backs off rather than switching plans.

The Pi requires Python 3 and `python3-cryptography` (already present at setup).
Its private `~/.config/choppercheck-feeders/` directory contains
an Ed25519 `ingest-key.pem`, owner-readable only. Any legacy
`opensky-credentials.json` stays private and unused. Only the public SPKI
verifier is published in `relay/wrangler.toml`.
The Worker checks signatures, bounded payloads, signed timestamps and duplicate
uploads; the endpoint does not confer administrative access. Rotate the signing
key by replacing the private Pi key and deploying its matching public verifier.

Copy the Python file to `~/.local/share/choppercheck-feeders/` and the
`choppercheck-supplemental.service` unit to `~/.config/systemd/user/`. Verify the
unit, reload the user manager and enable/start it after the Worker is deployed.
Inspect `collector-status.json` in the data directory, the user service and the
relay's `/health` → `flightPool.supplemental`. Stop with
`systemctl --user disable --now choppercheck-supplemental.service`.

The Durable Object stores one latest supplemental batch, separately from its
existing source state. Upload failure does not bypass collection budgets or
disable existing providers. Original position times determine live/last-seen
expiry even through cache reads, restarts or Pi outages. The website receives
the usual readsb-shaped feeds, separately credited, filtered to existing circles.

SBS identity/velocity messages do not renew position timestamps. The relay
discards OpenSky from legacy signed uploads and removes stored OpenSky batches
on startup; other signed sources remain usable. Health reports OpenSky disabled.
Unknown values stay absent. Known helicopter-operator callsigns select a bounded
ADSBDB aircraft lookup (at most one per 30 seconds, cached seven days); only the
returned type or reported rotorcraft category determines classification. Callsign
alone never makes an aircraft a helicopter. No route lookup or route database is
copied. The existing [ADSBDB API](https://github.com/mrjackwills/adsbdb) credits
PlaneBase for aircraft metadata. Aircraft not identified by category, cached
metadata or a current source can remain unclassified.

## ADSBHub contribution

`choppercheck-adsbhub-feed.service` uses the existing `socat` package to send
local SBS output on loopback port 30003 to `data.adsbhub.org:5001` over IPv4.
The registered station must select SBS and outbound Client mode. Do not enable
forwarded MLAT or inject another network's aggregate into this contribution.

Install the unit under `~/.config/systemd/user/`, verify it with
`systemd-analyze --user verify`, then enable it with
`systemctl --user enable --now choppercheck-adsbhub-feed.service`.
An enabled user manager with lingering is needed for operation after logout and
at boot. On the audited receiver, `loginctl show-user` reported `Linger=yes`.
An inactivity timeout and systemd restart handle quiet periods and disconnections.

Inspect with `systemctl --user status choppercheck-adsbhub-feed.service`.
Stop with `systemctl --user disable --now choppercheck-adsbhub-feed.service`.
No inbound router ports are required.

The account must separately authorise the receiver's public IP for the aggregate
on TCP port 5002 and select SBS output. Account setup does not prove access; read
actual messages. A changing home public IP needs an update in ADSBHub settings or
a separately configured secure dynamic-IP updater. This unit does not install
that updater. The vendor's old shell script disables TLS validation; do not
copy that behaviour. Its IPv4 discovery alias had a hostname/certificate mismatch
during the 1 December check; the equivalent `www` HTTPS endpoint verified normally.

ADSBHub SBS data includes malformed/short identifiers in the observed stream.
Discard records without a valid six-character ICAO hex. Callsign prefixes alone
do not prove helicopter type, and receiving a message does not prove its position
changed recently. Validate original timestamps and partial-record merging before
publishing this as a new live website source.

Official references: [contribution](https://www.adsbhub.org/howtofeed.php) and
[aggregate access](https://www.adsbhub.org/howtogetdata.php).

## OpenSky contribution

`install-opensky.sh` installs the official arm64 Debian package. It requires a
private `opensky.preseed`, the downloaded package under `opensky-package/`, and
an `opensky-package.sha256` checksum alongside the installer. Prepare these
privately, review the package and configuration, then execute the installer on
the receiver with sudo. It checks architecture, package identity and checksum,
and refuses to overwrite an existing installation/configuration.

Configure the actual website username, existing antenna coordinates/altitude,
default dump1090 branch and loopback Beast port 30005. Leave a new receiver's
serial empty so OpenSky assigns one; never invent a serial. API client IDs and
API credentials do not belong in feeder configuration. The package creates its
own unprivileged `openskyd` service account and enabled system service.

Inspect `systemctl status opensky-feeder.service`, private serial configuration,
collector login logs and the signed-in **My Sensors** page. An active process is
insufficient evidence that the correct account is receiving contributions.

API collection is separate from feeding. It additionally requires private OAuth
credentials, qualifying non-commercial use, and verified credit allowance. Do
not enable a public API integration merely because package installation passed.
Do not publish receiver serials, location, credentials or unredacted setup logs.

Official references: [Debian packages](https://opensky-network.org/feed/debian),
[receiver setup](https://opensky-network.org/feed/raspberry),
[API authentication/quotas](https://openskynetwork.github.io/opensky-api/rest.html).

## ADSB IQ contribution and private evaluation

This is a feeder/API-access setup only. Public regional-buffer permission was
requested with the user's approval and is pending; do not enable a website
collector until clarified. See the [dated access report](../../docs/audits/2026-12-01-adsbiq-access.md).

Use the existing readsb binary and local Beast output. First check that a vendor
ADSB IQ installation is absent, that readsb supports `--uuid-file` and
`beast_reduce_plus_out`, and that forwarded MLAT is disabled. Do not feed another
network's aggregate into this contribution. Copy `adsbiq-access.py` into
`~/.local/share/choppercheck-feeders/` and its three `choppercheck-adsbiq-*` unit
files into `~/.config/systemd/user/`. The supplied unit uses `/usr/bin/readsb` and
loopback port 30005; verify these on the actual receiver before enabling it.

Run `python3 ~/.local/share/choppercheck-feeders/adsbiq-access.py init` to prepare
the persistent private identity. Verify the units with `systemd-analyze --user
verify`, reload the user manager, and enable/start
`choppercheck-adsbiq-feed.service`. Then run the helper's `register` action once;
it saves credentials privately and does not print them. Registration grants the
provider rights over contributed aircraft data under its current terms. This
setup does not send precise antenna coordinates, enable ADSB IQ MLAT, subscribe
to alerts or install an automatic updater.

Start `choppercheck-adsbiq-heartbeat.service` and require a successful result,
then enable/start `choppercheck-adsbiq-heartbeat.timer`. The timer runs every five
minutes. The unit verifies server HMAC acceptance, not just HTTP status. Check
the feed's restart count and all existing feeders. User lingering is required
for startup after reboot and operation after logout.

Private state is under `~/.config/choppercheck-feeders/adsbiq/` (0700); `uuid` and
`registration.json` are owner-readable only (0600). Registration can contain a
credential-bearing statistics URL as well as API/HMAC keys: never print or
commit the response. The manual `probe` action makes one Shetland/North Sea
query, saves `evaluation.json` privately and prints only counts and quota
headers. It does not upload anything to the website. Its persistent 30-second
minimum cooldown honours longer 429 waits. Do not infer a daily allowance from
the absence of quota headers, or automate repeated probes as a collector.

Stop this contribution with `systemctl --user disable --now
choppercheck-adsbiq-feed.service choppercheck-adsbiq-heartbeat.timer` and stop
`choppercheck-adsbiq-heartbeat.service` if running. This does not affect readsb,
other contributions or the shared website collector. Retain the UUID for a
later restart; provider account/data deletion is a separate action. Stopping
the contribution does not revoke the provider's licence to data already sent.

## AeroDataBox contribution and free-only access

The user requires **zero spending**. Use a direct AeroDataBox account with no
active paid subscription, payment method or chargeable overages. Feeding can
earn API credits without a subscription; credits do not establish useful
offshore coverage or permission to expose a competing data feed. Do not choose
Starter/Growth/Scale or a marketplace paid plan to get past an empty balance.
If earned credits are insufficient, API collection must remain off.

`choppercheck-aerodatabox-feed.service` runs the existing readsb binary in a
separate unprivileged network process. It takes local Beast on loopback port
30005 and contributes only the receiver's own observations to the documented
`feed.aerodatabox.com:30004` transport with `beast_reduce_plus_out` and UUID
attribution. It does not open the SDR, replace the main decoder, scan precise
coordinates or install an AeroDataBox MLAT client. Keep forwarded MLAT disabled.

Prepare a new persistent UUID under
`~/.config/choppercheck-feeders/aerodatabox/uuid` (directory 0700, file 0600),
preserving it on later installs. Copy the unit into `~/.config/systemd/user/`,
verify it with `systemd-analyze --user verify`, reload the user manager and
enable/start `choppercheck-aerodatabox-feed.service`. Verify the local source,
connector, restart count, lingering and all previous services. A running unit
alone does not prove server ingestion. Do not publish the station UUID or its
home connection details.

Once the station is recognised, claim that UUID in the direct account's **My
Receivers** page. The provider says this may take up to 15 minutes after feeding
starts. Verify online status and received positions there. The conversion
dialog must be checked for the actual exchange rate and conversion minimum. The
published guide said 500 credits; the live account on 1 December required 100.
Do not invent a qualification date or guaranteed earning rate.

The current API contract supports targeted flight and airport-board lookups
with `withLocation=true`. A location is optional and must be tested; preserve
its `reportedAtUtc`, not the flight-status `lastUpdatedUtc`, as position time.
There is no documented whole-region live-aircraft endpoint in the inspected
contract. Account credits, helicopter availability and public-map terms still
need checking before implementing any scheduled API collector. Keep any API
key private, use fixed request budgets and stop on unavailable credit/429.

Rollback: `systemctl --user disable --now
choppercheck-aerodatabox-feed.service`. This leaves the main receiver and other
feeds alone. Preserve the private UUID for a later restart; account unlinking
and provider data deletion are separate actions.

References: [feeding and credits](https://aerodatabox.com/feed),
[direct API contract](https://doc.aerodatabox.com/docs/openapi-direct-v1.json),
[pricing](https://aerodatabox.com/pricing), [terms](https://aerodatabox.com/terms).

## Flightradar24 contributor benefit

FR24 is a receiver contribution for a free **Contributor** website account,
used for manual comparisons/history. It is not a website aircraft-data source
and does not include API access. The
[setup record](../../docs/audits/2026-12-02-fr24-contributor-setup.md) contains
the verified account outcome, pinned vendor package/checksum and current limits.

`choppercheck-fr24-feed.service` is a user unit using an extracted official
ARM64 binary under the versioned private feeder application directory. No
vendor maintainer scripts, second decoder or system updater cron are installed.
It reads readsb's existing loopback port 30005 as `beast-tcp`, with FR24 MLAT,
RAW, BaseStation and MPX outputs off. Its key/config remain in the private
`~/.config/choppercheck-feeders/fr24feed.ini`; never add that file to Git.

Check `systemctl --user status choppercheck-fr24-feed.service` and FR24's
**My data sharing** Online status. The local monitor file is
`~/.local/share/choppercheck-feeders/fr24-monitor.txt`. A running process alone
does not prove ingestion or account benefits. Stop only FR24 with
`systemctl --user disable --now choppercheck-fr24-feed.service`.

The status/configuration web server is reachable on the home LAN at port 8754.
In the installed vendor version, `bind-interface=127.0.0.1` did not restrict
that listener, and port zero selected a random port. Do not claim localhost
isolation from those settings. No router/firewall changes were made. An upgrade
requires a verified official package and deliberate versioned unit-path change;
this standalone binary is not updated by apt.
