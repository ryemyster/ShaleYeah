# Changelog — shaleyeah-mcp-client

## [Unreleased]

- #1183: `MCPClientError.detail` says for `invalid_input` which argument breaks which rule of the tool's schema, such as `observations.0.statement: minLength 1`. It never holds the value, and the message of the error is unchanged.

- #867: a copy of an `EventEmitter` is the emitter itself. Before, the service failed on every question after a model had called several tools at once, because its lock could not be copied.

- #1054: export `missing_credential`, and `load_mcp_config` reads `PREFIX_MCP_PREFLIGHT_ATTEMPTS` (1 to 3, 2 by default).

- #1061: update the locked libraries to versions without known vulnerabilities.

- #995: add `describe_tools`, `tool_digest` and `call_tool(expected_digest=...)`. New error code `tool_changed`. Listing accepts at most 256 tools. Existing calls behave as before.

- #1023: update `mcp` to 2.4.0. No client behavior changes.

- #819: `scripts/check_geowiz.py` accepts `--live-sources` and `--credentials` to check one real source and print a redacted record. The default run stays offline.

- #815: document the employee runtime's resolver as a credential provider for this client. No client behavior changes.

- #688: move Research out of the displaced generic-wrapper inventory. Its owned typed tools, independent compatible peer and current source/context/review checks run in the Research employee qualification; the shared client still covers the two remaining wrappers.

- #686: remove Drilling Engineer from the retired generic-wrapper test inventory; its native employee package owns typed task/source mapping and compatible external-service controls. Shared client transport and the four remaining wrappers are unchanged.

- #685: remove Title Analyst from the retired callable-wrapper inventory. Its
  native package owns instrument-bound tools, compatible external MCP and
  credential-denial controls; the shared client tests the five remaining
  wrappers. No transport or authentication behavior changes.

- #683: move Legal Analyst out of the remaining callable-wrapper inventory. Its native
  package owns exact memo/source tools, external MCP and protected review controls;
  the shared client continues to exercise the seven remaining wrappers. No wire API changes.

- #682: Move Risk Analyst out of the remaining callable-wrapper test inventory
  after its native role mappings replace the old wrapper. Its protected external
  MCP and source/review controls run in the employee and matching backend suites;
  the shared client still exercises all eight remaining wrappers.

- #722: Add a shared validated role environment loader and migrate all nine remaining Python callers to the selected client; preserve private credential resolution, canonical results and failure classifications.


- #722: client 0.3.0 pins the MCP 2026-07-28 stateless profile with maintained Python SDK 2.3.0 and HTTPX2. Preserve outward result keys, credential/schema/audit bounds and cancellation; reject all redirects and return interrupted input as a blocker without automatic command replay. Update independent Node interoperability, installed consumers and source/fixture controls.

- #574: client 0.2.0 depends on contracts 0.3.0; adds optional keyword event emitter, native MCP metadata, measured attempts/retries/failures, private JSONL and required/optional sink policies. Installed-wheel checks include host task/review/eval hooks. Calls without events preserve their API.


- #667: installed-consumer isolation now includes the declared evaluation 0.2.0 wheel and Geologist native trace/qualitative-judge adapter controls. Client transport API is unchanged.

- #666: installed-consumer isolation now builds the Geologist's declared evaluation/contract wheels and tests the registered confirmation evaluator; client transport API is unchanged.

- #670: actual protected-Geowiz interoperability control now supplies a reviewed fixture source grant and checks distinct source-access audit evidence instead of relying on a nonexistent file. Client transport API is unchanged.

- #679: added independently buildable Python MCP HTTP client with pinned SDK,
  configured credential references/destinations, bounded preflight retries,
  cancellation/cleanup and safe typed failures without post-dispatch replay.
- Moved the useful Geologist discovery/schema/structured-result/legacy-error
  controls into this package; retained role mappings in Geologist.
- Added private-file, genuine SDK auth/redirect, deadline/cancel/reconnect,
  isolated wheel and actual protected Geowiz interoperability controls.
- Runtime identity, source rights, durable context, domain review and professional
  performance remain separate qualification work; no registry publication or
  hosted deployment is implied.
