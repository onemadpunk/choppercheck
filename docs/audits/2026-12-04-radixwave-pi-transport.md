# Radixwave home-collector transport, 4 December 2026

Baseline: `dc7435c`, after PR #43. Credential provisioning is authorised and
complete, but the provider returns HTTP 403 to the Cloudflare allowance request.
The repair's explicit client identification did not change that response. This
establishes a failed Worker request, not the provider's exact blocking policy.
Both the PC and the restored Pi connection successfully verify the same Free
allowance. No Radixwave aircraft positions had reached production at this stage.

## Demonstrated reason to continue

At 09:50 UTC one capped private North Sea query from the PC returned 47 aircraft.
The actual application normaliser, a 45-second freshness limit and the existing
North Sea circle were used for comparison against contemporaneous HTTP 200
replies from browser-direct Airplanes.live and the relay's FlyItaly, ADSBHub and
adsb.fi inputs. Ten unique fresh helicopters were in that baseline. Radixwave
had sixteen within the same circle, including seven absent from the checked
baseline: six airborne and one explicitly reported on the ground.

Selected diagnostic identities: airborne HKS18F / G-WNSV, ULR82E / G-VINP,
ULR81A / G-CGYW, ULR92G / G-VINT, HKS413 / LN-ONV and LTR66S / LN-OEB;
ground BHL76A / G-CMBH. Their observation ages were 6–23 seconds. This is a
bounded private test, not evidence that those positions were already live on
ChopperCheck, a guarantee of continuing coverage, or a whole-FR24 comparison.
Raw responses remain in ignored private storage.

The user restored the existing PC-restricted Pi setup key. A zero-unit allowance
probe through SSH, with the API key kept only in memory, returned HTTP 200:
Free, 6 of 25,000 units, no billed overage and maximum REST response 250.
The Pi's installed collector matched the repository after line-ending
normalisation, and its existing user service was active.

## One budget, a different network path

`RADIXWAVE_TRANSPORT=pi` keeps scheduling, Free-plan checks, quota reservations,
expiry and regional snapshots inside the same global Durable Object. Public
flight requests register offshore demand and read cached reports; they neither
receive credentials nor issue upstream API requests. Other sources are unchanged.

The existing authenticated, signed Pi upload can receive one short-lived job
and submit its result on a subsequent upload. No new public authentication
endpoint, receiver, paid hosting or API account is created. The central object
first leases a zero-unit usage check. Only verified Free/no billed overage and
remaining quota permit a capped aircraft job. A lease and its data reservation
are persisted before the job is returned. Each job is delivered once, expires
after 45 seconds and survives coordinator restart. Late, unknown and repeated
results cannot refresh a snapshot. Lost/failed data jobs retain their reserved
unit; no refunds or duplicate query leases defeat the monthly cap.

The global 75-second daytime/ten-minute night schedule governs reservations,
shared by all visitors and both rectangles. Actual API fetch and publication
also include the Pi's ten-second upload scheduling latency. The collector
independently spaces all Radixwave calls by at least 1.1 seconds, persists its
executed job IDs before requesting data, and rejects replayed, expired or
unrecognised paths. Only the usage endpoint and the two exact capped offshore
queries are accepted. The API key is private in the Pi configuration with mode
0600 and is never included in signed payloads, status files or browser assets.

The bridge runs in a separate thread. Its failures cannot stop ADSBHub or
adsb.fi collection. If an optional result would exceed the signed payload cap,
it becomes a small failed-result acknowledgement while the existing feeds
still upload. Original provider times, `seen_pos` and explicit ground labels
are preserved. The standard 45-second live and ten-minute retained-report
rules still apply. No source migration changes flight-to-rig certainty.

## Validation and rollout

Local TypeScript, hook-order lint and all **162** normal tests pass, including
six broker tests. The Python collector's **14** tests pass both locally and
on the Pi in a separate staging directory. They cover request/lease duplication,
restart behaviour, signed authentication, inactive demand, paid/low allowance,
storage failure, late results, regional separation, original observation ages,
private key permissions, payload isolation and bounded paths.

At preparation time the staged script was not yet running. The completed
rollout and fresh production comparison are recorded below. Provider
provenance/public-buffer clarification remains pending; this transport change
does not establish a new licensing grant.

## Restart-resilient demand follow-up

PR #44 passed CI and deployed after the privately authorised Pi key was installed
with mode 0600. The collector update has a preserved backup; its user service
and existing uploads stayed healthy and the receiver PID was unchanged. A live
North Sea Radixwave snapshot reached the relay, with Free verification and
central reservations working. A subsequent comparison caught that snapshot
after its 45-second live window, so it was correctly retained rather than
counted as fresh additional coverage.

Recent offshore demand was still held only in object memory. Persist it with
the same state as quotas and leases, at most once per area per thirty seconds,
and expire it after two minutes without demand. Demand updates share the same
serial queue as job/result state, preventing stale writes from overwriting a
reservation. Health lists active areas without identifying visitors. A new test
restarts the object, supplies only a Pi poll, checks the next budgeted job is
issued, then verifies collection stops after idle expiry. This protects the
asynchronous collector against object eviction without adding standing queries.


## Completed rollout and production evidence

The user explicitly approved storing the Radixwave key privately on the Pi.
The initial automatic approval rejection of that new destination was resolved;
the installer wrote mode 0600 over encrypted SSH without printing the key. The
existing script was backed up, the tested update installed atomically and only
the user collector service restarted. Its active/enabled state, linger, normal
ADSBHub/adsb.fi uploads and unchanged receiver PID were verified. Temporary SSH
setup access was removed at completion; key-only authentication was then denied.

PR #44 merged as `38db84d`; PR #45 merged as `312efd8`. Final
[CI](https://github.com/onemadpunk/choppercheck/actions/runs/47314878003),
[relay deployment](https://github.com/onemadpunk/choppercheck/actions/runs/47315359238)
and [Pages deployment](https://github.com/onemadpunk/choppercheck/actions/runs/47315359278)
passed, including all 163 normal tests and the phone/desktop checks. All 14
Python collector tests also passed on the actual Pi. Live health ultimately
confirmed Pi transport, both active areas, Free verification and the new durable
scheduling code. Cloudflare can defer adoption of updated object code for five
minutes even after a deployment succeeds; this explained the temporary absence
of the new health field. See its [official code-update guidance](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/).

At **10:25:56 UTC**, the live North Sea response and contemporaneous direct
Airplanes.live reply both returned HTTP 200 with valid current snapshots. The
existing full pool had nine unique fresh helicopters. Radixwave supplied sixteen
fresh helicopters inside the same regional circle; **seven** were absent from
the checked baseline: **two airborne and five on the ground**. The airborne
additions were ULR92G / G-VINT and HKS167 / LN-OQP. The ground additions were
HKS36K / G-EMEK, HKS16A / G-EMEH, HKS18F / G-WNSV, BHL60B / G-IACD and
LTR86S / LN-OEC. All seven reports were 17–23 seconds old. The relay-only
addition metric was eleven; including browser-direct Airplanes.live reduced
the verified full-pool additions to seven, so eleven is not the result.

The actual Crew / Flights / Loaded coverage screen also displayed fresh airborne
ULR92G and HKS167 with Radixwave attribution and separate dated ground reports.
These were real service reports, not smoke fixtures or projected positions.
At 10:29 UTC the account still reported Free, 15 of 25,000 units, no billed
overage (meter as of 10:29:02). The central counter showed nine reservations
and a 23,994 ceiling, accounting for the six private-test units and preserving
the 1,000-unit reserve. No paid service or billing option was activated.

This is a demonstrated production coverage improvement in a bounded sample.
It does not establish all-FR24 parity, uninterrupted offshore coverage, a known
flight leg or operator readiness. Original ages and live/retained separation
remain in force. The provider provenance/reuse enquiry is still pending. The
[machine-readable receipt](2026-12-04-radixwave-pi-release.json) contains selected
diagnostic facts; raw position responses and credentials remain excluded.
