# Test Infrastructure MCP

From this package:

```sh
pnpm build
pnpm type-check
pnpm lint
pnpm test
node scripts/check-extraction.mjs --bundle NEW_EMPTY_BUNDLE_DIRECTORY --report EXTRACTION_REPORT
python3 scripts/check-containers.py --bundle VERIFIED_BUNDLE_DIRECTORY --report CONTAINER_REPORT
```

Tests use real temporary private source files and review stores, exact frozen synthetic inputs and offline model responses. The generic MCP test uses the compiled stdio entry and separate human CLI. Installed qualification checks actual packet/source/output evidence. Full native HTTP and compatible external-service checks require loopback binding.

The package test command requires 90% source line coverage. Extraction checks isolated source compilation, archive contents, wheel/production installation, generic and external clients, native review/restart/revocation and actual output grading. After `npm ci --omit=dev`, the server starts from the installed archive with its production dependencies only. The check deletes earlier builds first, so that no old file enters an archive. The container check needs Docker and runs the employee and the server as two separate containers: submission, a forged save, approval, restart and withdrawal. Failed or unexecuted checks do not establish a technical or professional pass.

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
