# Local testing

Run the README's package checks with locked dependencies. Employee tests cover configured native definition, strict JSON, retained context, actual-output grading, external MCP substitution and the frozen scorecard. Decision tests use actual private operator files, offline normalized API snapshots, a generic MCP client, separate enrolled human CLI, source revocation and current installed qualification.

The full native fixture drives real ADK Gemini and Anthropic adapters with offline provider responses and a separate protected MCP process. It tests original source reads, actual returned work, human review, restart, deterministic resume, changed inputs and revocation. Its test-only HTTPX transport forwards protocol messages to the real stdio process. That bridge does not certify deployed HTTP transport. Shared HTTP authentication/transport controls and final supported-mode verification remain separate evidence.

The backend's extraction command is:

```sh
node scripts/check-extraction.mjs --bundle /absolute/new/private/bundle --report /absolute/private/extraction.json
```

It checks independent source, installed employee wheels, a production tool archive, generic/external clients and current protected continuation. It needs no Docker installation or new image. The archive and lock hashes belong to the exact report; do not substitute a source test result for installed-package evidence.

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `investment-installed-http.json` beside the extraction report, binding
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
