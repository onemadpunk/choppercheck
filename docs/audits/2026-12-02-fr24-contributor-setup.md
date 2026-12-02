# FR24 contributor setup, 2 December 2026

## Result and purpose

The user requested FR24 contribution for its free comparison perks. They approved
using their chosen Gmail account and the receiver's configured antenna location.
The official signup completed, FR24's account page showed the receiver **Online**,
and Google sign-in reached the **Contributor** account without entering a new
FR24 password. The billing page stated that the subscription is connected to
the feed account and showed **No transactions to show**. No paid trial, API plan,
card, purchase or paid-subscription cancellation was involved.

The [sanitised receipt](2026-12-02-fr24-contributor-setup.json) records the account
observations and Pi checks. The browser account/data-sharing page was kept open
for the user. This provides manual comparison tools, not a new FR24 position
input or redistribution licence for ChopperCheck. No daytime missing-helicopter
comparison was performed as part of installation.

## Installed software and configuration

Official ARM64 package: [fr24feed 1.0.57-1](https://repo-feed.flightradar24.com/rpi_binaries/fr24feed_1.0.57-1_arm64.deb),
7,013,724 bytes; SHA-256:

`67ab7c998a4675de572ff759f80b43e8ca0b22cf1985c19a8b09ad101584963a`

The package's files were extracted under the user's private application
directory; its Debian maintainer scripts were not run. Those scripts include
USB/kernel/permission changes that this network-only setup does not require.
No second decoder, RTL driver, udev reload, system-wide install or updater cron
was installed. This is a pinned standalone installation, not an apt-managed
`fr24feed` package.

The [user unit](../../scripts/pi/choppercheck-fr24-feed.service) runs the official
binary from `~/.local/share/choppercheck-feeders/fr24-official-1.0.57-1/vendor/usr/bin/fr24feed`.
It is enabled with existing user lingering, so an SSH session is not required
to keep it running or start it on boot. The private configuration is
`~/.config/choppercheck-feeders/fr24feed.ini` (0600 in a 0700 directory).
The sharing key is not in this repository. Private registration details and
configuration backups remain on the Pi; do not publish them or the station ID.

Verified input/output settings:

```ini
receiver="beast-tcp"
host="127.0.0.1:30005"
raw="no"
bs="no"
mpx="no"
mlat="no"
mlat-without-gps="no"
http-listen-port="8754"
```

FR24 consumes readsb's existing local Beast stream. The
[official sharing instructions](https://www.flightradar24.com/share-your-data)
require disabling FR24 MLAT when contributing to other networks. The
[manual](https://repo-feed.flightradar24.com/fr24feed-manual.pdf) documents the
network receiver and separate RAW/BaseStation outputs. The user approved the
disabled duplicate outputs after the wizard's port/RAW prompts were ambiguous.
Automatic approval review initially rejected that answer; it was not bypassed.
The saved host/output settings were then explicitly enforced and passed the
vendor's `--validate-config` before service activation.

## Observed management-interface limitation

This binary's documented `bind-interface="127.0.0.1"` setting, also supplied on
the command line, did **not** restrict its web listener in this installation.
The actual listener was wildcard IPv6/dual-stack and an HTTP status-only request
from the home PC received 200. Do not describe the management page as restricted
to localhost merely because the setting is present.

A bounded check of port zero found that it selects an ephemeral TCP port rather
than disabling the server. The fixed port **8754** was restored. The management
page is reachable on the home LAN; no router port-forwarding or firewall change
was made by this task. The private configuration file permissions do not by
themselves establish web-interface access restrictions. Any further network
restriction needs a separately verified mechanism; no broad firewall or
security-setting change was introduced here.

## Verification

- The vendor validated the final network-only configuration; the user unit
  passed `systemd-analyze --user verify`.
- FR24 reported receiver connection and server connection in UDP mode, with
  increasing received message counts. This proves the contribution path is
  working; it is not a helicopter-coverage count.
- The existing readsb and supplemental collector retained their original
  process/start identities. The seven existing system receiver/feed services,
  ADSBHub, ADSB IQ and AeroDataBox contributions stayed active.
- ADSB IQ's heartbeat is a timer-driven one-shot: inactive between executions
  is expected; its timer was active. Do not report that alone as a failed feed.
- The website collector kept uploading only ADSBHub/adsb.fi and reporting
  OpenSky disabled. No website/relay behaviour or polling budget was changed.
- The initial non-interactive signup console was closed once the interactive
  registration succeeded. It had never received registration inputs; the
  active feeder was not targeted by that cleanup.
- FR24's account **Online** status independently confirmed network ingestion,
  and its Contributor/billing pages confirmed the account benefit.

Only operations/documentation files change in Git. No frontend/relay deployment
or repeat of unrelated browser smoke tests is needed for these files. The
contribution/service checks above are the validation for this installation.

## Operations

```sh
systemctl --user status choppercheck-fr24-feed.service
systemctl --user restart choppercheck-fr24-feed.service
# Stop only this contribution:
systemctl --user disable --now choppercheck-fr24-feed.service
```

The private `fr24-monitor.txt` in the feeder data directory reports current
connection/message statistics. Avoid dumping whole configs or logs into public
issues: they can contain sharing keys, station identifiers and coordinates.
The system-level `fr24feed-status` wrapper is not installed/used by this standalone
user unit. To upgrade, verify a current official package and update the versioned
binary path/unit deliberately; do not run a generic installer over the receiver.

Contributor access depends on continued feeding. FR24's
[activation guidance](https://support.fr24.com/support/solutions/articles/3000115332-complimentary-contributor-plan-when-sharing-data)
and [current contributor offer](https://www.flightradar24.com/add-coverage)
describe the free benefit and separate API access. Existing paid subscriptions
would need separate attention; this account's observed billing had no transactions.

## Final follow-up

At **21:48:21** and **21:50:21 UTC**, the same FR24 process reported **2,419**
and **2,731** received messages, with receiver/server connections present. These
are received radio-message counts, not unique aircraft or helicopter positions.
The unit was enabled, the heartbeat timer active, and readsb's forwarded-MLAT
flag was absent. Original decoder/collector process identities were unchanged.

The temporary registration scratch file was removed, keeping the active private
key/config and backups. Temporary setup access was then revoked; a new key-based
SSH login was denied as expected. No account sign-in/password step remains
outstanding: the Contributor account and Online receiver were verified in Chrome.
