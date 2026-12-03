# Local testing

Build first, then run the package-local commands listed in the README. The test
suite uses synthetic data and no live provider key. It exercises eight rule
controls and defects; zero rules/observations; missing references; malformed
schemas; exact hashes/IDs/units/bases; partial failures; bounded defect details;
private storage/restart/expiry; task/profile/source revocation; model outage;
HTTP identity/correlation; and a real configured stdio client.

`pnpm test:coverage` requires at least 90% line coverage of package source.
`pnpm qualify --report <file>` executes the 22 versioned cases in
`examples/qualification-cases.json` and writes a metadata scorecard. Detection
precision/recall use 16 labeled control/defect cases. Source coverage is separate;
reviewer effort remains null until observed. These initial research-assisted
labels do not measure field or professional accuracy.

`pnpm test:extraction` copies only this package and declared archives to a
separate temporary directory, runs its clean build/coverage suite, then repeats
behavior checks against installed production code. Temporary files are removed.
A failure blocks the extraction report. Container tests run on a Docker-capable
host from that same extracted production lock; they are required in CI.

If access is denied, inspect current principal/scopes, task/profile references,
approved profile hash and source grants. If a result is untested, inspect its
missing source/reference or unsupported basis. If configuration is unavailable,
check file ownership/permissions and supported versions. Never replace an error
with a success template or change permissions to make a failing fixture pass.

QA employee tests also run native offline Gemini/Anthropic tool journeys against
the protected service: read a real failed result, draft exact work, prepare with
host-owned context, restart and stop on revoked sources. Operator/installed-verifier
tests exercise a separately enrolled exact decision and retain the original failure.
The CI container-pair check repeats protected native continuation in separately
installed employee/tool images; local absence of Docker never counts as a pass.

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `qa-installed-http.json` beside the extraction report, binding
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
