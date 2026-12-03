# Test Development locally

Run the README's locked package checks. Tests use synthetic data and offline model responses. Full native/external/protected HTTP tests require a host that permits loopback listeners. If a host forbids binding, retain that environment failure and obtain the mandatory hosted journey before merge; do not report it as passed locally.

The independent source/wheel/archive check is `node servers/development/scripts/check-extraction.mjs --bundle EMPTY_OWNED_DIRECTORY --report REPORT_FILE` from the repository root. It records artifact and dependency-lock hashes and executes outside the source workspace. The plain JavaScript production client uses compiled output with production dependencies.

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `development-installed-http.json` beside the extraction report, binding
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
