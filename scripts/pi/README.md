# Receiver additions

These files support the existing readsb receiver; they do not replace its OS,
SDR configuration or other feeder services. Private receiver details and keys
belong on the receiver, not in this repository.

## Shared website collector

`collect-supplemental.py` reads ADSBHub's aggregate SBS stream, polls OpenSky every
120 seconds and uploads signed snapshots to the relay every ten seconds. One
collector serves all website visitors. Provider calls do not depend on visitor
count. The four-credit OpenSky query costs at most 2,880 credits/day; the next
allowed request and remaining balance persist across restarts. A 429 uses the
provider's wait time or the next UTC day. No faster feeder entitlement is assumed.

The Pi requires Python 3 and `python3-cryptography` (already present at setup).
Its private `~/.config/choppercheck-feeders/` directory contains
`opensky-credentials.json` and an Ed25519 `ingest-key.pem`, both owner-readable
only. Only the public SPKI verifier is published in `relay/wrangler.toml`.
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

SBS identity/velocity messages do not renew position timestamps. OpenSky uses
`time_position`, not `last_contact`, with metres/second converted to feet/knots.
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
