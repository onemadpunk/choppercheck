# Requested pooled Radixwave trial, 3 December 2026

Historical preparation record. The original 24-hour/3,000-unit proposal below
was superseded by the user-requested [monthly offshore budget and board matching](2026-12-03-offshore-budget-board-matching.md). Neither proposal activated the source or uploaded its key.

Baseline: `5118945`. After the successful private API comparison and source
enquiry, the user explicitly requested adding the feed to ChopperCheck while
awaiting a reply, to measure its effect in the existing site. The user clarified
that this means a pooled-feed trial, rather than an external-map link. The
provider's partner-data distinction remains unresolved; this trial request is
not evidence of a provider licensing grant.

## Prepared behaviour

The optional source joins existing feeds inside the single global `FlightPool`
Durable Object. It collects the previously tested `57,62,-5,8` bounding box,
limited to 250 aircraft, and filters the result into each intersecting regional
circle. This covers the tested North Sea/Shetland/southern Norwegian area, not
all configured regions. All visitors and regions share one collection, no more
often than every 30 seconds. Original provider time and position age are
preserved; the browser still selects the freshest position, removes live
reports after 45 seconds and treats older ground/last-seen reports separately.
Source attribution links to Radixwave and identifies the trial. Other providers
continue to be collected independently.

Two explicit UTC configuration dates limit the proposed trial to
**3 December 18:00 through 4 December 18:00**. A missing key, invalid/overlong
window, future start or expiry prevents collection. Dates can be adjusted before
activation if the current window is no longer useful; activation is not implied
by committing them.

Before collecting positions, `/v1/usage` must confirm Free, no billed overage and
the required limits. This is rechecked every 15 minutes. A durable UTC-month
counter reserves one unit before each data request, including attempts which
fail, with a maximum of 3,000. The observed remaining allowance can lower that
ceiling, leaving 100 units unallocated. A continuously used 24-hour trial at
30-second spacing requires at most 2,880 data requests; each capped response
costs at most one published unit. Storage failure, provider refusal and budget
exhaustion stop this optional input. No billing/upgrade API is used.

Health shows trial dates, snapshot time, result and reservations without keys.
Regional `coverageTrial.freshAdditionalHelicoptersInRelay` compares fresh raw
helicopter records against existing **relay** inputs, including ground context.
It does not account for browser-direct Airplanes.live and is not a whole-site
missing-helicopter count or confirmed rig inbound count. Live comparison must
check observation ages and the actual browser pooling result before claiming
an improvement. Edge replies may remain cached for the normal five seconds;
previous browser reports retain their ordinary expiry/retention rules.

## Activation status and approval review

**Prepared, not live.** Automatic approval review rejected provisioning the
private API key to GitHub Actions because the user had approved testing/a trial
but had not explicitly named GitHub Actions as the credential destination. The
rejected process did not execute. No key was sent to GitHub or Cloudflare.
The encrypted local credential remains available on this PC.

The reviewable deployment workflow would read `RADIXWAVE_API_KEY` from the
repository's Actions secrets and provision it as a private Worker secret. User
approval must explicitly cover both GitHub Actions for
`onemadpunk/choppercheck` and the existing Cloudflare relay Worker before that
credential operation is retried. Do not bypass the rejection by using a
different route to the same destination. The code/branch and remaining checks
can be completed without the secret.

## Validation

TypeScript and hook-order lint pass. All 146 normal tests pass, including the
eight targeted trial tests. They cover shared concurrent/multi-region collection,
restart-safe budgets, low remaining allowance, paid-plan rejection, storage
failure before spending, provider backoff, source/time-preserving pooling,
malformed rows, deduplication, disabling and expiry. The frontend build and
Worker dry-run passed. Final branch CI will repeat the complete suite and
phone/desktop smoke checks before release. No private credential or provider
position dataset is included in this change.
