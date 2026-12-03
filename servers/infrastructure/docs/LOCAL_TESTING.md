# Test Infrastructure locally

Run the package README's locked lint, coverage and qualification commands. Tests use synthetic operator files, normalized offline API snapshots and offline provider responses. Native and compatible-peer fixtures execute real separate MCP stdio processes; the HTTPX bridge is test-only. Generic and plain JavaScript production clients use compiled stdio output directly.

From the repository root, run `node servers/infrastructure/scripts/check-extraction.mjs --bundle EMPTY_OWNED_DIRECTORY --report REPORT_FILE`. It builds and checks independent source, Python wheels and production Node archives outside the workspace, recording exact artifact/lock/revision hashes. Its eleven required controls include actual-output grading, current source rights, context/review restart and installed qualification. A failure remains a failure; no test is deselected for a restricted host.

Deployed HTTP access policy, real provider dispatch and operator/professional correctness require their own evidence. Technical fixture qualification establishes none of those by itself.

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `infrastructure-installed-http.json` beside the extraction report, binding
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
