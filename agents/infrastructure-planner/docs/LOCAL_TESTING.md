# Test Infrastructure locally

Run the package README's locked lint, coverage and qualification commands. Tests use synthetic operator files, normalized offline API snapshots and offline provider responses. Native and compatible-peer fixtures execute real separate MCP stdio processes; the HTTPX bridge is test-only. Generic and plain JavaScript production clients use compiled stdio output directly.

From the repository root, run `node servers/infrastructure/scripts/check-extraction.mjs --bundle EMPTY_OWNED_DIRECTORY --report REPORT_FILE`. It builds and checks independent source, Python wheels and production Node archives outside the workspace, recording exact artifact/lock/revision hashes. Its eleven required controls include actual-output grading, current source rights, context/review restart and installed qualification. A failure remains a failure; no test is deselected for a restricted host.

Deployed HTTP access policy, real provider dispatch and operator/professional correctness require their own evidence. Technical fixture qualification establishes none of those by itself.

The backend's installed extraction run separately exercises real HTTP through
its packaged launcher. Explicit HTTP fixture mode leaves the MCP client's HTTP
transport unpatched; the baseline stdio bridge remains a separate control.
Unknown modes or foreign fixture endpoints fail before dispatch. See the
[technical qualification runbook](../../../docs/mvp/technical-qualification.md)
for the required mode evidence and current acceptance limits.
