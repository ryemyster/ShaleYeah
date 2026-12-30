# Integrating Geowiz

Geowiz is a separate MCP tool backend. The Geologist is an ADK/Python employee;
a generic compatible MCP client can also call granted tools. The reference
profile is MCP 2026-07-28, explicitly selected through the shared SDK's
stateless adapter. Clients pin that revision and authenticate every request;
older initialization/session clients are rejected.

## HTTP client boundary

Configure [HTTP identity/scopes](HTTP_ACCESS.md) first. The endpoint is `/mcp`.
Clients send a dedicated MCP bearer credential on every request. There are no
sessions to open or end. Provider keys grant no MCP authority.

A TypeScript client declares the official MCP dependency:

```typescript
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";

const transport = new StreamableHTTPClientTransport(endpoint, {
  requestInit: { headers: { Authorization: `Bearer ${resolvedMcpCredential}` } },
});
const client = new Client(
  { name: "external-geology-client", version: "0.1.0" },
  { versionNegotiation: { mode: { pin: "2026-07-28" } } },
);
await client.connect(transport);
try {
  const result = await client.callTool({
    name: "assess_quality", arguments: { filePath: permittedPath },
  });
  consumeValidatedResult(result);
} finally {
  await client.close();
}
```

Endpoint selection, credential resolution, permitted path and result consumption
are trusted client responsibilities. The official transport is imported from
its declared package; the ShaleYeah SDK does not re-export it. See the actual
[generic-client test](../tests/http-access.test.ts).

Discovery advertises actual schemas. Preserve `isError`, structured evidence,
matching text and `synthesis.status`; protocol completion does not accept
employee work. The shared [result contract](../../../sdk/docs/ARCHITECTURE.md#tool-contracts-and-result-compatibility)
and [confidence semantics](../../../sdk/docs/confidence-metadata.md) apply.

## Employee, source and review boundaries

The Geologist's role adapter in `app/geowiz_mcp.py` calls the installed
[Python MCP client](../../../sdk/python/README.md), with a validated endpoint and
dedicated credential reference. Actual protected connection controls pass.
It does not use the retired TypeScript LocalAgentRuntime or a fixed employee port.

Files resolve on the tool host under separately configured source/workspace
controls. The initial [LAS review contract](LAS_REVIEW.md) returns exact-byte
provenance, observed completeness and explicit missing evidence. Preserve its
unknowns, assumptions and packet revision. A name that is no source
of the task is refused with `unknown_source` and the IDs that the caller can read.
Optional formation annotation uses the configured model runtime; see
[provider setup](../../../docs/model-providers.md). After an outage only the note
is missing, and `synthesis.status` says why. No measurement is made up in its place.

Without a [review](HUMAN_REVIEW.md) in the private configuration, nothing can be submitted or saved. To submit, call
`draft_finding` with your finding and send the returned `work` and `finding` to `prepare_review` with your context.
Geowiz refuses work that it did not write. Agent confirmation or approval prose cannot
replace the executing backend gate.

STDIO is managed by a trusted local launcher. Remote deployments inject identity
and audit adapters through the [SDK API](../../../sdk/docs/http-access.md), then
qualify actual IAM/TLS, source/review and hosting. See [deployment](DEPLOYMENT.md)
and [local tests](LOCAL_TESTING.md).
