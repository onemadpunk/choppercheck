# Receiver additions

These files support the existing readsb receiver; they do not replace its OS,
SDR configuration or other feeder services. Private receiver details and keys
belong on the receiver, not in this repository.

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
