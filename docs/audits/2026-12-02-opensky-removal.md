# OpenSky website input removal, 2 December 2026

## Reason and scope

The user rejected paid OpenSky access and authorised removing the website input.
A later reply on ticket 838173 declined no-cost public integration, contrary to
the earlier automatic feeder permission. The [published terms](https://opensky-network.org/about/terms-of-use)
require an agreement for live REST integrations. No paid licence was accepted.
The reply itself also describes variable low-altitude/offshore reception;
payment would not establish the missing helicopter coverage.

This change removes OpenSky OAuth/API collection from the Pi website collector,
filters older signed OpenSky uploads without discarding their ADSBHub/adsb.fi
entries, and purges stored OpenSky supplemental batches when the Durable Object
starts. Health explicitly identifies OpenSky as disabled. The public data notice
no longer claims that this integration has free permission. Existing source
credits remain available for historical attribution.

Other sources and the separate OpenSky receiver contribution are preserved.
No receiver frequency, antenna position, paid plan or account was changed.
Legacy private OAuth/budget files remain private and are unused by the new
collector. No credential values are included here.

## Verification and Pi installation

- TypeScript, hook-order lint, **138 Node tests**, **7 Python collector tests**
  and production build passed locally. Regression cases cover old mixed uploads,
  OpenSky-only input, stored-state purging/restart, and continued free-source
  output. Browser smoke/deployment verification follows below.
- The installed Pi file matched its expected prior checksum before replacement.
  Private backups of the collector and user unit were made; the new collector
  was syntax-checked and its service restarted successfully.
- The shared collector, ADSBHub feeder, readsb, adsb.fi feeder and independent
  OpenSky feeder were all active after installation.
- At approximately **19:13 UTC**, the collector status showed successful uploads
  containing only ADSBHub and adsb.fi, with `disabledSources: ["opensky"]`.
  These were aggregate regional aircraft counts, not a helicopter coverage test.
  The old OpenSky budget modification time remained **19:11:22 UTC**, more than
  a former two-minute polling interval earlier.
- Installed collector SHA-256:
  `65fb469065d9703869bde9f4f16ca1f12225a1d7a0ce4569cce95552beba3571`.
- Crew smoke passed 13 synthetic checks on each of phone/desktop sizes. Final
  Pi checks again showed both remaining supplemental sources uploading and all
  seven pre-existing system receiver/feed services active. The old OpenSky API
  budget timestamp remained unchanged. Temporary setup access was removed and
  a fresh key-based SSH login was denied as expected.

## State before relay publication

Pi collection was stopped before the relay/public-notice changes were published.
The old relay could retain its last uploaded OpenSky batch for up to ten minutes;
that was not a new OpenSky API request. The completed release below supersedes
that intermediate state.

The separate [additional-source research](2026-12-02-additional-position-sources.md)
records conditional leads. None has yet been proved to replace the missing
ULR91X offshore position. No future task or monitoring automation was scheduled.

## Released and verified at 21:03 UTC

[PR #41](https://github.com/onemadpunk/choppercheck/pull/41) merged as
`7ef71e7673dee58788239ff4a7368c58f7efc404`.

- [Manual Checks #29](https://github.com/onemadpunk/choppercheck/actions/runs/46950045786)
  passed on the exact PR head `7dce0937e0b547784e2f373dbaf59fb4e1636a2b`;
  the later automatic [PR check](https://github.com/onemadpunk/choppercheck/actions/runs/46951654263)
  also succeeded. These cover the Worker bundle, TypeScript/lint, 138 tests,
  build and synthetic phone/desktop smoke checks.
- The automatic [relay deployment](https://github.com/onemadpunk/choppercheck/actions/runs/46969524415)
  and [Pages deployment](https://github.com/onemadpunk/choppercheck/actions/runs/46969524581)
  both succeeded at the merged code revision. No duplicate deployment was needed.
- The [production receipt](2026-12-02-opensky-removal-release.json) records HTTP
  200 for health, North Sea flights, the data notice and site. Health explicitly
  reported OpenSky disabled, with ADSBHub and adsb.fi healthy. The regional reply
  contained those sources and no OpenSky entry. The preceding relay-only probe
  also contained FlyItalyADSB; individual upstream availability varies.
- The published notice marks OpenSky disabled and removes the former free-use
  claim. The frontend JavaScript asset is unchanged because this is a relay,
  Pi collector and static-notice change. UI verification is from local/CI smoke,
  not a new actual browser session or a daytime missing-helicopter comparison.
- The separate OpenSky outward receiver feed remains active; no OpenSky API
  licence, subscription or payment was accepted. Temporary setup access remains
  revoked. No message to OpenSky or another provider was sent.

The user also identified FR24's contributor perks as useful for comparisons.
The [source research](2026-12-02-additional-position-sources.md#fr24-contributor-perks-as-a-comparison-tool)
now distinguishes the free Contributor subscription, which can help manual
historical comparisons, from paid API access. No FR24 setup was performed.
