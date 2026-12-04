# Radixwave activation, 4 December 2026

Historical first activation and diagnostic record. The subsequent [Pi transport](2026-12-04-radixwave-pi-transport.md) and [release receipt](2026-12-04-radixwave-pi-release.json) record the completed live integration and additional helicopter coverage.

Baseline: `e5e399e`, with the tested PR #42 implementation already deployed.
After the explicit question naming private GitHub Actions secrets in
`onemadpunk/choppercheck` and the existing Cloudflare relay Worker, the user
replied: "yes you may do whatever is needed for this project". This authorises
the proposed private-key provisioning and capped Free collector. The earlier
automatic approval rejection is resolved by this explicit answer.

## Provisioning and first observation

The existing encrypted local credential was decrypted only in process memory,
encrypted with GitHub's repository public key and uploaded to the private
`RADIXWAVE_API_KEY` Actions secret. GitHub returned HTTP 201. The key was not
printed, committed, placed in a browser asset or written to a plaintext file.
The existing relay workflow then provisioned the private Worker secret:
[deployment 47307834887](https://github.com/onemadpunk/choppercheck/actions/runs/47307834887)
succeeded. No paid plan, upgrade, card or overage option was selected.

At 09:36 UTC, live health showed active configuration, but `free allowance not
verified`, zero reserved data requests and no snapshots. A bounded North Sea and
central Norway comparison retrieved HTTP 200 from the existing relay and direct
Airplanes.live. No Radixwave positions were present, so no additional production
coverage was established. The raw response receipts stay in ignored private
storage and are not published as a dataset.

The same credential's zero-unit usage endpoint returned HTTP 200 from this PC:
Free, 5 of 25,000 units used, no billed overage, maximum REST response 250 and
one request per second. This does not establish why the Worker request failed.
The provider reply to the existing reuse/provenance enquiry was still absent
from a scoped mailbox check. No new email was sent.

## Repair

The collector now identifies requests as ChopperCheck with its public site URL.
Free-plan failures expose the HTTP status, a restricted set of documented error
codes and fixed failed-check names. They never copy provider bodies, arbitrary
error text, account identifiers or credentials into public health. Both JSON and
non-JSON HTTP refusals are covered. All existing Free-plan, no-billed-overage,
durable-budget, pacing and expiry checks remain mandatory before collection.

Local TypeScript, hook-order lint and all 156 tests pass; the targeted collector
suite also passes after JSON/non-JSON diagnostic coverage. Release CI, repair
deployment and the next bounded live comparison remain to be recorded. An
active configuration, HTTP 200, an uploaded key or passing tests alone is not
evidence of more fresh helicopters reaching the map.
