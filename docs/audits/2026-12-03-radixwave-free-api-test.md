# Successful free Radixwave API test, 3 December 2026

Subsequent authorised outreach: at 12:41 UTC on 3 December, at the user's
request, an enquiry was sent using Gmail to `hello@radixwave.com`, subject
`ChopperCheck: identifying reusable positions in the free API`. It asks how to
identify licensable observations and whether the free terms cover our regional
collector, short shared cache and public map JSON. Gmail confirmed sending and
the SENT-labelled message was verified. No reply or grant was established.
The test-time account and access observations below remain unchanged.

Baseline: `445a39f`. The user requested setting up and testing the free API and explicitly approved creating a private test key. The user completed account/password creation, accepted the terms and confirmed the email. One key named `ChopperCheck coverage test` was created on **Free**. No paid plan, trial, payment method, Pi feeder or public integration was configured.

**The API test succeeded:** HKS38N / G-EMEH / 407f56 was returned with a recent position in both targeted lookups, while the checked existing public feeds and North Sea relay returned no matching aircraft shortly after the first lookup. This advances the [earlier public-map lead](2026-12-03-adsbwin-coverage-followup.md) to demonstrated API coverage. It does not close the live ChopperCheck gap or establish permission to redistribute that observation.

## Bounded test and comparison

| UTC | Request / surface | Result |
| --- | --- | --- |
| 12:09:13 | `GET /v1/usage` | HTTP 200; plan `free`, 25,000 units, one request/second with burst 5, maximum 250 REST aircraft, no stream entitlement |
| 12:09:14 | `GET /v1/aircraft/407f56` | HTTP 200, one positioned HKS38N / G-EMEH / EC75 record, provider-reported `seen_pos` 4.001 seconds; `type: other` |
| 12:09:14 | `GET /v1/aircraft?bbox=57,62,-5,8&limit=250` | HTTP 200; 60 aircraft, including 24 records matching the selected helicopter type/category list. 23 had provider-reported position ages at most 45 seconds. HKS38N appeared here too |
| 12:09:14 | `GET /v1/usage` | HTTP 200; metering snapshot still preceded the queries, so its zero usage was not treated as the final count |
| 12:09:32–42 | Existing Airplanes.live, adsb.fi, adsb.lol hex lookups and North Sea relay | All HTTP 200, no 407f56. Relay supplied FlyItalyADSB, ADSBHub and adsb.fi snapshots, containing 95, 97 and 101 records respectively |
| 12:10:36 | Repeat `GET /v1/aircraft/407f56` | HTTP 200; same identity, a changed position and updated telemetry; provider-reported `seen_pos` 5 seconds; `type: other` |
| 12:10:36 | `GET /v1/usage` | HTTP 200; asynchronous metering showed the first two units, plan `free`, overage not billed |
| Approximately 12:11–12:12 | Signed-in console Overview | **Free**, **3 of 25k** units, three counted requests, zero rejected, **not billed**; one active test key |

There were three aircraft-data queries and three usage queries. No recurring polling was installed. The selected helicopter type/category list is a diagnostic selection, not a complete classifier. The regional count is not 24 newly discovered missing aircraft. Only HKS38N was individually checked across the three existing public endpoints in this test; other regional rows were not all traced through every browser feed.

Times are request-start timestamps, not synchronised radio-message receipts. Position age is what the provider reported; the provider's snapshot clock was slightly ahead of the local request clock. HKS38N's changing coordinates were inspected privately but are not exported here. The selected aircraft lies within the configured North Sea query region. This single segment does not demonstrate complete route or fleet coverage.

## What remains unresolved

The target's API row exposes `type: other`, with no field identifying the observation's receiver-network owner or redistribution licence. **`other` must not be interpreted as proof of partner origin or own-network origin.** It is insufficient to resolve [adsb.win's documented display-only partner restriction](https://adsb.win/privacy-license). Their licence warns that the live API currently merges sources with different rights.

[Radixwave terms](https://radixwave.com/terms/) allow personal/non-commercial Free projects and describe public attribution, while separately restricting raw-data redistribution and competing data services. Confirm that these useful helicopter observations are licensable and that ChopperCheck's private collector, short shared cache and public map/browser JSON are permitted at zero cost. No enquiry was sent; this setup approval was for a key and testing.

The positive coverage result makes this a concrete provider enquiry, rather than another speculative feeder installation. A free Feeder allowance or stream could be assessed after access rights are resolved. Neither was activated during the test. Keep the existing pooled sources if integration proceeds.

## Credential handling and validation

The key was captured without printing it and saved as Windows-user-encrypted DPAPI ciphertext under ignored local `tmp/private/radixwave/`. The temporary plaintext file was removed. The encrypted credential is for this PC, not a Pi deployment. Raw API responses remain in that ignored private directory; public documentation contains only selected diagnostic facts and hashes. No key, key prefix, account/key identifier, password or full aircraft dataset is committed.

The [sanitised receipt](2026-12-03-radixwave-free-api-test.json) was parsed and asserted against the private inputs. `git diff --check` passed. Application tests were not rerun because no production code changed.
