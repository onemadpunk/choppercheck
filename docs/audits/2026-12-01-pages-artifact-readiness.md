# Pages artifact readiness

The supplemental flight integration was already released and checked live at
`891041a`. The subsequent receipt/metadata follow-up `02fb583` built and passed
its tests/smoke but failed at Pages artifact lookup twice in run `46687176168`.
The existing published site and relay continued serving the verified release.

Both uploads succeeded. Attempt 1 finalised artifact `15509312008`, named
`github-pages-46687176168-1`, at 16:09:06 UTC; the deploy step listed zero artifacts
one second later. Attempt 2 finalised `15510933372`, with suffix `-2`, at
16:17:04 UTC; its deploy step listed one artifact but could not find the new name.
A later REST listing contained both correctly named artifacts. This points to
artifact-index propagation, rather than a failed build or mismatched names.

The [deploy action](https://github.com/actions/deploy-pages/blob/v4/src/internal/api-client.js)
uses `DefaultArtifactClient.listArtifacts()` against the runtime artifact index.
The workflow now checks that same index for this attempt's exact artifact name
before calling deploy-pages. It makes at most 12 checks, five seconds apart,
inside a two-minute step timeout. An old attempt cannot satisfy readiness;
duplicates and API errors surface explicitly. It does not create a second Pages
deployment or conceal failures with `continue-on-error`.

The official artifact SDK is pinned at `2.3.2` and installed with scripts disabled
under runner temporary storage. GitHub's `github-script@v8` provides the normal
action runtime context. Provider keys, application dependencies, Pages data and
token permissions are unchanged. The build artifact is uploaded before the SDK
installation, so that tooling is not shipped in the website.

Three deterministic tests reproduce empty/previous-attempt indexes followed by
readiness, bounded exhaustion, duplicates and API errors. The release PR records
CI and actual publish results; a passing unit test alone does not prove GitHub's
artifact index has propagated.

The [ULR83J trace](2026-12-01-ulr83j-trace.json) separately records the user's
remaining missing-helicopter example. This publish fix does not solve that
upstream data-availability gap.
