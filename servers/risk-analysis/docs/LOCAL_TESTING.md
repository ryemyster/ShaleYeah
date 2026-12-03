# Local Risk Analysis checks
First install the matching native employee from the repository root:
```sh
uv sync --project agents/risk-analyst --locked
```
Then run these from the backend package:
```sh
pnpm build
pnpm type-check
pnpm lint
pnpm test
```
The suite uses synthetic operator files and offline model responses, with real MCP and review transitions. Loopback listeners must be permitted. It checks arithmetic against independently authored references, denied/stale/forged sources, human changes/rejection/approval, installed qualification, restart and replay. The generic MCP consumer uses the compiled entry.

From the repository root, independent packaging and containers use:
```sh
node servers/risk-analysis/scripts/check-extraction.mjs --bundle NEW_EMPTY_BUNDLE_DIRECTORY --report EXTRACTION_REPORT
python3 servers/risk-analysis/scripts/check-containers.py --bundle VERIFIED_BUNDLE_DIRECTORY --report CONTAINER_REPORT
```
Use new owned absolute destinations. Extraction installs declared dependencies and runs isolated source, wheel and archive controls. Container checks require Docker and consume the verified bundle; missing runtime or a failed control produces a blocked decision. Reports retain exact artifact/lock hashes. Fixture success does not certify professional risk judgments.

For startup failures, check private file permissions, enrolled IDs, current source grants, exact revisions and required audit/verifier configuration. Error messages intentionally omit source contents and credentials.

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `risk-installed-http.json` beside the extraction report, binding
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
