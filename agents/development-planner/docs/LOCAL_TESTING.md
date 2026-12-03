# Test Development locally

Run the README's locked package checks. Tests use synthetic data and offline model responses. Full native/external/protected HTTP tests require a host that permits loopback listeners. If a host forbids binding, retain that environment failure and obtain the mandatory hosted journey before merge; do not report it as passed locally.

The independent source/wheel/archive check is `node servers/development/scripts/check-extraction.mjs --bundle EMPTY_OWNED_DIRECTORY --report REPORT_FILE` from the repository root. It records artifact and dependency-lock hashes and executes outside the source workspace. The plain JavaScript production client uses compiled output with production dependencies.
