# Working on ChopperCheck

## Read before changing the app

1. Read `README.md`, `docs/HANDOVER.md` and the most recent report under `docs/audits/`.
2. Check the current branch, worktree changes and GitHub main/deployment state. The dated audit is a baseline, not a claim about future availability.
3. Use `docs/FEATURES.md` to distinguish implemented functionality, live observations, estimates, proposed changes and unverified capabilities.

## Project context

- This is an existing production service with real users. The user wants previous AI Studio and Claude work preserved and understood before extending it.
- Multi-source aircraft pooling is intentional. Request every available feed and merge by aircraft/observation time; a successful sparse feed must not suppress another source.
- A visible page polls after approximately five seconds plus request time. Hidden pages stop aircraft polling. Relay caching must be assessed independently from browser refresh frequency.
- Feeder status does not prove that the deployed API key has its feeder allowance activated. Record provider quota headers without exposing keys when checking this.
- Shared-cache hits and simultaneous cold-cache requests are different cases. Check both. In-memory state is local to a Worker instance; Cache API storage is not a global quota coordinator.
- Aircraft proximity/track does not confirm destination, an approach clearance, a rig landing, a rescue task or the reason for a turnback.
- Keep observations and model estimates separate, preserve timestamps and missing-data labels, and avoid claiming operational or regulatory validation from passing software tests.
- Live browser checks must preserve the user's saved interface preferences. `?new=1` and `?new=0` persist the Crew/original layout choice across tabs on the same browser profile. Use an isolated test context where possible; otherwise restore the original preference and close agent-created preview tabs before finishing. Leaving the map visible is not sufficient to restore its opening layout.

## Verification

- Normal checks: `npm run check`, `npm run lint`, `npm test`, `npm run build`, then the existing smoke check where browser tooling is available.
- Lint currently checks hook order only. The legacy test file in `scripts/` is excluded from the normal test command and contains obsolete fixtures.
- HTTP 200 and `/health` `ok: true` do not prove that a feed has fresh or complete data. Check source results, fields, timestamps and the visible outcome.
- Live diagnostics are bounded and read-only. Use the documented audit scripts; do not load-test upstream providers or production to simulate concurrency. `scripts/audit-cache.ts` provides a local mocked example.
- Update the handover and relevant status/operations documents when behaviour changes. Preserve dated evidence; choose a new output filename or archive before rerunning a dated audit.
- Do not copy raw pasted setup logs into the public repository: they include home receiver details and identifiers.
