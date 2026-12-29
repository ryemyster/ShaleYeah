# Python MCP client

`shaleyeah-mcp-client` is an installable HTTP client for independent employee
packages. It uses the maintained Python MCP SDK for stateless protocol handling.
It has no ADK, model-provider, business-role, warehouse or monorepo-source import.

The first consumer is [Geologist](../../agents/geologist/README.md). Other ADK
employees, including [Risk Analyst](../../agents/risk-analyst/README.md) and
[Legal Analyst](../../agents/legal-analyst/README.md) and
[Market Analyst](../../agents/market-analyst/README.md), also use
this client for the selected wire profile. Adopted employees test their protected
role tools in their own required qualification jobs. This package tests the shared
client and verifies that no generic employee dispatcher remains in CI ownership.
Connection compatibility does not complete those roles' employee workflows.
Its installed-wheel isolation check also installs the consumer's declared portable
evaluation/contract wheels. Portable contracts 0.3.0 is now a client runtime
dependency for event validation; the evaluation package remains a consumer dependency.
The role keeps its tool names, inputs, prompts and review responsibilities;
this package owns credential handling, bounded connection setup, discovery,
schema checks and result preservation.

## Install and use

For a role caller, `load_mcp_config("RISK_ANALYSIS", default_endpoint)` reads
`RISK_ANALYSIS_MCP_URL`, `RISK_ANALYSIS_MCP_ACCESS_TOKEN_FILE`,
`RISK_ANALYSIS_MCP_TIMEOUT_SECONDS` and
`RISK_ANALYSIS_MCP_REQUEST_TIMEOUT_SECONDS`. Other callers use their documented
prefix. The file reference is resolved only at dispatch; missing credentials
fail safely. Defaults are 30 seconds total and 10 seconds per request, bounded to
at most 120 seconds. Remote endpoints require HTTPS; local HTTP is limited to
loopback. The backend must separately configure identity/scopes and audit.

From this directory:

```sh
uv sync --locked
uv run --locked ruff check .
uv run --locked pytest -q --cov=shaleyeah_mcp --cov-fail-under=90
uv build --wheel
```

For a separate repository, install the built
`dist/shaleyeah_mcp_client-0.3.0-py3-none-any.whl`. Nothing has been published
to a package registry by this change. Declare `shaleyeah-mcp-client==0.3.0` as a
dependency and supply that wheel or your approved package index. Local Geologist
development uses an explicit editable uv source; its built wheel has the normal versioned
dependency and works with this client wheel outside the checkout.

```python
from pathlib import Path
from shaleyeah_mcp import FileBearerCredential, MCPClientConfig, call_tool

config = MCPClientConfig(
    endpoint="http://127.0.0.1:3001/mcp",
    credential=FileBearerCredential(Path("/absolute/private/geowiz-mcp-token")),
    allow_loopback_http=True,
)
result = await call_tool(config, "assess_quality", {"filePath": "approved.las"})
if result["isError"]:
    # Preserve the failure for the employee/human to assess.
    ...
```

Configure the actual tool's inputs and ingress policy; the example requires a
trusted scope grant. Start Geowiz with its [private local setup](../../servers/geowiz/docs/HTTP_ACCESS.md).
Its current quality tool uses fixed metrics; successful transport does not
establish source quality or professional correctness.

## Configuration and credentials

`MCPClientConfig` is frozen. It requires a validated endpoint and asynchronous
credential provider. A provider resolves one dedicated bearer credential from a
trusted reference on each attempt; another secret manager can implement that
callable. Provider keys and model arguments are not consulted for tool authority.

HTTPS is required except explicit loopback development HTTP. URL credentials,
query strings/fragments, invalid ports and non-ASCII/control characters are
rejected before credential resolution. Redirects and ambient HTTP proxy trust
are disabled; TLS verification remains enabled. Use an approved exact destination.

`FileBearerCredential` accepts an owned private regular file, at most 4096 bytes.
Group/other permissions and final-component symlinks are rejected. This adapter
needs POSIX `O_NOFOLLOW`; operators must protect parent directories. Its reference
and credential provider are excluded from representations. It rereads on the next
call/attempt; no token is returned in the result envelope. The employee runtime's
`credentials.bearer_credential` supplies the same interface from Vault, the OS
keychain or cloud identity; see [credentials](../../docs/credentials.md).

| Setting | Default | Accepted bound |
| --- | --- | --- |
| `total_timeout` | 30 seconds | Greater than zero through 120 |
| `request_timeout` | 10 seconds | Greater than zero through 120; total deadline still applies |
| `preflight_attempts` | 2 | 1 through 3, including the first attempt |
| `retry_delay` | 0.1 seconds | 0 through 10, within the total deadline |
| `max_response_bytes` | 1048576 bytes (1 MiB) | Positive integer through 16777216; bounds every JSON/SSE response |
| `protocol_versions` | `("2026-07-28",)` | This exact qualified profile; other revisions fail before credential resolution |
| `allow_loopback_http` | `False` | Explicit boolean; affects loopback only |

The transport pins MCP 2.4.0, HTTPX2 2.13.1, AnyIO 4.14.2 and JSON Schema 4.26.0.
Locks and qualification record transitive dependencies; a new pin/profile needs
the conformance suite again. Primary implementation references:
[modern HTTP transport](https://github.com/modelcontextprotocol/python-sdk/blob/v2.4.0/src/mcp/client/streamable_http.py),
[client call boundary](https://github.com/modelcontextprotocol/python-sdk/blob/v2.4.0/src/mcp/client/session.py)
and the [official migration guide](https://py.sdk.modelcontextprotocol.io/migration/).

## Results and failures

The returned dictionary retains `content`, `structuredContent` and `isError`.
It validates advertised input/success-output schemas, structured-only results,
matching JSON text and bounded paginated discovery. Unknown/duplicate tools,
repeated cursors, more than 32 pages, inconsistent results and excessive legacy
wrapper nesting fail closed. Native tool errors and recognized legacy failures
stay errors; partial output stays partial. Errors need not match success schemas.

Transport/contract failures raise `MCPClientError`, a `RuntimeError` with stable
`code`, `category` (`auth_required`, `user_action`, `retryable`, `permanent`)
and `effect_unknown`. Its message excludes raw exception text, headers,
credentials and remote error prose. Tool content is retained as domain evidence;
the employee's audit/export layer must apply its data/redaction policy.
For `invalid_input`, `detail` names the argument and the rule of the tool's schema
that it breaks, and never the value. Nothing was sent then.

Only transient connection/setup/discovery failures before `tools/call` may retry.
401/403, redirects, incompatible profiles/schemas and credential problems stop.
After dispatch starts, no tool is automatically replayed. A failed/timed-out
dispatch is conservatively marked `effect_unknown`; investigate before another
action. A `retryable` category does not authorize replay of an uncertain effect.

One call owns a fresh pinned client and closes its local HTTP/stream resources.
It sends no initialization handshake, transport session ID or session DELETE.
The HTTP response hook rejects every redirect, including same-origin redirects
the maintained transport could otherwise follow. Catalog caching is disabled so
each call discovers current schemas within its own credential scope.
Response framing and streamed bytes are checked before decoding. The selected
profile requests identity encoding and rejects compressed responses, so a
compressed body cannot bypass the configured byte limit.

The adapter uses the maintained SDK's manual single-call boundary. An
`input_required` response becomes a safe `user_action` failure with an uncertain
effect; it never triggers automatic MRTR or header-mismatch replay. The owning
employee presents the blocker and follows its configured review/input workflow.
MCP input requests or opaque request state are never human approval.

Cancellation propagates and timeouts remain typed failures. A later independent
call checks its credentials and discovers tools again. Network failure cannot
guarantee server termination or rollback; operation-specific recovery remains
required. Employee context and reviewed continuation persist through their own
durable records. There is no custom protocol loop or pooled transport authority.

## Review a server's tools

`describe_tools(config)` lists what a server offers, with the same limits as a call, and runs
nothing. `tool_digest(tool)` identifies its name, description, inputs, outputs and annotations.
Pass that value as `call_tool(..., expected_digest=...)`, and a tool that has changed since the
review is refused with `tool_changed` before anything is sent to it.

## Verify interoperability and extraction

From the repository root after building the SDK and Geowiz:

```sh
bash sdk/python/scripts/check-isolation.sh
uv run --project agents/geologist --locked python sdk/python/scripts/check_geowiz.py
```

Isolation builds client/Geologist wheels, installs locked dependencies and both
wheels into a temporary Python 3.12 environment, clears inherited source paths,
checks installed module locations and runs helper/role controls outside the
checkout. The second command starts the actual protected Geowiz local launcher
with temporary private credentials and checks authorized read, denied save,
anonymous denial and redacted audit. No model/IAM keys are used.

Shared CI runs these controls, helper lint/coverage and the first consumer's
package tests. The control now uses a permitted LAS fixture, canonical source
provenance and distinct source-access audit; [source setup](../../servers/geowiz/docs/DATA_SOURCES.md)
remains a separate executing-backend requirement. Fleet clients, real identity issuers/TLS, professional source
acceptance, backend human-review grants and full release qualification remain
with their owning issues. Ingress credentials do not approve geological work.

See [SDK HTTP access](../docs/http-access.md) and the
[migration ledger](../../docs/legacy-migration-ledger.md) for boundaries and
remaining employee adoption owners.

Installed-consumer isolation also installs the declared evaluation 0.3.0 wheel
and exercises Geologist's native trace adapter, private host-input reader and
independent qualitative judge controls. See [evaluation grading](../../agents/geologist/docs/LOCAL_TESTING.md#run-adk-evals).
Calls without an event emitter preserve the existing transport API; event-enabled
calls additionally send bounded correlation metadata through native MCP.

## Optional employee events

Import `EventEmitter`, `EventExportError`, `create_jsonl_sink` and
`load_jsonl_emitter` from `shaleyeah_mcp.events`. Pass `events=emitter` to
`call_tool(...)` to record starts, outcomes, preflight retries and uncertain effects.
It sends validated `_meta` through pinned MCP 1.28.1. Calls without the option
retain their previous behavior. A required export failure raises value-free
`MCPClientError(code="audit_unavailable")`; dispatched calls are never replayed.
Optional export failures increment emitter health.
[Employee event setup](../../docs/employee-events.md) documents private settings,
redaction, ordering and independent host review. Client source code imports no
ADK/provider/evaluation runtime. The installed-wheel check includes these hooks.

All fourteen employees have native CI owners. Investment Chair releases the last generic dispatcher registry entry in #690. Each owning job runs named-tool, external-peer and protected source/review/context checks; the shared client stateless interoperability, private credentials, transport, event and result suites remain required. Connection compatibility still does not certify professional correctness.
