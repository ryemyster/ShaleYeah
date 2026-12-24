# Local testing

Install the paired employee dependencies with `uv sync --locked` in
`agents/reservoir-engineer`, then build this package and run `pnpm test`.
The suite covers numerical kernels, current source binding, input/unit/time/grain
failures, observed diagnostics, published production files, independent stdio,
protected HTTP, actual native output grading, separate human review and
restart/replay/revocation. Provider responses are offline fixtures; no paid keys
are needed. Expected denial cases emit safe failed-tool events.

Run `node scripts/check-extraction.mjs --bundle /absolute/new/empty-bundle --report /absolute/report.json`
for independent source, wheel and production archives. Run
`python3 scripts/check-containers.py --bundle /absolute/bundle --report /absolute/container-report.json`
for the separate non-root images. Inspect exact receipts and limitations. A
missing runtime, archive or selected qualification is a failure, not a skipped
success. Build and package tests alone do not establish container support.

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `reservoir-installed-http.json` beside the extraction report, binding
the actual catalog/schema, distribution, profile and lock identities.

See the [technical qualification runbook](../../../docs/mvp/technical-qualification.md)
for the finite mode/composition matrix, authoring-fixture dependencies, commands,
CI evidence admission and limits. A denied local listener is an execution limit;
the required hosted control must pass before acceptance.

The packaged launcher records access denials with the accepted `blocked` event
status and `errorCode: access_denied` (#810). Installed HTTP checks require
anonymous/scope denial to retain 401/403 with valid redacted audit. They also
make the owned audit journal unavailable, require 503, and restore its bytes;
required audit failure must still prevent access.
