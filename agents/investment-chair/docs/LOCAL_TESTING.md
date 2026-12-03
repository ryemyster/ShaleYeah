# Local testing

Run the README's package checks with locked dependencies. Employee tests cover configured native definition, strict JSON, retained context, actual-output grading, external MCP substitution and the frozen scorecard. Decision tests use actual private operator files, offline normalized API snapshots, a generic MCP client, separate enrolled human CLI, source revocation and current installed qualification.

The full native fixture drives real ADK Gemini and Anthropic adapters with offline provider responses and a separate protected MCP process. It tests original source reads, actual returned work, human review, restart, deterministic resume, changed inputs and revocation. Its test-only HTTPX transport forwards protocol messages to the real stdio process. That bridge does not certify deployed HTTP transport. Shared HTTP authentication/transport controls and final supported-mode verification remain separate evidence.

The backend's extraction command is:

```sh
node scripts/check-extraction.mjs --bundle /absolute/new/private/bundle --report /absolute/private/extraction.json
```

It checks independent source, installed employee wheels, a production tool archive, generic/external clients and current protected continuation. It needs no Docker installation or new image. The archive and lock hashes belong to the exact report; do not substitute a source test result for installed-package evidence.

The backend's installed extraction run separately exercises real HTTP through
its packaged launcher. Explicit HTTP fixture mode leaves the MCP client's HTTP
transport unpatched; the baseline stdio bridge remains a separate control.
Unknown modes or foreign fixture endpoints fail before dispatch. See the
[technical qualification runbook](../../../docs/mvp/technical-qualification.md)
for the required mode evidence and current acceptance limits.
