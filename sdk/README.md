# @shaleyeah/sdk

TypeScript helpers for SHALE YEAH MCP tool servers: transport, models, review,
source boundaries, events and domain types. It does not read source files;
servers get verified snapshots from `@shaleyeah/connectors`.

## What this package is

The fourteen TypeScript MCP servers use this library. The fourteen ADK/Python
employees call those servers through MCP and install their own Python helpers.
Portable business records live in the independent
[`contracts/` package](../contracts/README.md), with matching JSON schemas and
Python/TypeScript validation.

The current version is 0.5.0. Versions 0.4 and 0.5 each removed parts of the public API, so
read the [migration guide](MIGRATION.md) before you upgrade. The
TypeScript SDK, business contracts and Python wheels have separate versions.
This source change does not publish a package release.

The SDK owns its compiler settings. Its runtime archive contains built code,
types, license and the migration guide. The
[reference extraction proof](../docs/reference-packages.md) installs the archive
with explicit contract/connector dependencies outside the checkout. The
[migration ledger](../docs/legacy-migration-ledger.md#sdk-source-and-public-exports)
records the source/consumer audit and public compatibility disposition.

## Quick start

For a consuming TypeScript package, install an available SDK release (or its
locally packed artifact) and declare Zod for the example schema. Checkout setup
uses [CONTRIBUTING.md](../CONTRIBUTING.md).

```bash
pnpm add @shaleyeah/sdk zod
```

```typescript
import { MCPServer } from "@shaleyeah/sdk";
import { z } from "zod";

// Build an MCP server
class MyServer extends MCPServer {
  constructor() {
    super({ name: "my-server", version: "0.1.0", description: "Echo a message", persona: { name: "Example", role: "example", expertise: [] } });
  }
  protected setupCapabilities(): void {
    this.registerTool({
      name: "echo", description: "Return the supplied message", type: "query",
      inputSchema: z.object({ message: z.string() }),
      outputSchema: z.object({ message: z.string() }),
      handler: async ({ message }: { message: string }) => ({ message }),
    });
  }
  protected async setupDataDirectories(): Promise<void> {}
}

const server = new MyServer();
await server.start();
```

## What's in here

| Module | What it gives you |
|--------|-------------------|
| `MCPServer` | Base class for all Tier 1 MCP tool servers |
| `createModelRuntime` / `writeReviewerNote` | Configured model adapters, and an optional unreviewed note about a result |
| `ServerFactory` | Standardized server bootstrap |
| `openLocalBinding`, `serveLocalHttp` | A server's private configuration, and its start on this computer's own address for one employee |
| `TaskSourceService` | The sources of a task: exact, current, permitted, and checked again before every answer |
| `EvidencePacketService`, `employeeEvidenceTools` | The same for documents with sections: read a section, find a quote, draft from quoted words, and show public records beside them |
| `importPublishedTable`, `describePublicRecords` | The whole import of a table that an agency publishes, and how it is shown |
| `draftedReview`, `DraftedReviewWorkflow` | The review of work that the server drafted itself. A role adds its names, its own part and how to draft |
| `draftedWork` | The frame around drafted work: its task, sources, revision and that nobody has reviewed it |
| `parseSharedWork` | Approved work that a reviewer gave to one other employee with the `share` command: its format and its checks |
| `EmployeeReviewWorkflow`, `createQualificationGuard` | The review steps and storage below it, and configured qualification helpers |
| `employeeQueryTool`, `employeeSourceTools`, `employeeReviewTools` | The tools of an employee's server, with safe refusals |
| `readPrivateJson`, `EventEmitter` | Bounded private configuration and correlated event export |
| Domain types | `LASData`, `GeologicalAnalysis`, `EconomicAnalysis`, `RiskAssessment`, etc. |

The SDK does not read source files. Servers get verified source snapshots from
`@shaleyeah/connectors` and parse them with their own reviewed parsers. The old
`FileIntegrationManager`/`FileFormatDetector` layer was removed in 0.5.0; see
[MIGRATION.md](MIGRATION.md).

## Running tests

From this package:

```bash
pnpm test
```

Tests cover supported public exports, clean builds and packed archives, model
adapters, MCP transport/results, scoped events, private file handling, review and
domain/file utilities. See [focused commands and test limits](docs/LOCAL_TESTING.md).
HTTP controls need a host that permits local listeners. Required hosted tests
and independent installed-package checks remain part of qualification.

## Building

```bash
pnpm build       # replaces this package's dist/ with the current build
pnpm type-check  # type-only, no emit
```

## Configuration

A server's optional model comes from a private [model configuration](../docs/model-providers.md),
never from a key in the environment. The echo example and transport tests need no model key. `MCPServer` uses stdio by default; setting
`PORT` selects HTTP. The SDK selects MCP 2026-07-28 explicitly for both
transports. Each HTTP request has its own protocol instance, bounded execution
time, body size and concurrency. There is no initialization handshake or
transport session ID. Older protocol clients receive an explicit rejection;
upgrade and pin their modern profile before connecting. See
[HTTP configuration and lifecycle](docs/ARCHITECTURE.md#transport-modes-mcpserver)
and [deployment settings](docs/DEPLOYMENT.md).

HTTP requires explicit local/remote `http.access` configuration, a dedicated
credential or trusted verifier, scoped policy and audit sink. Setting PORT alone
fails before listening; use [HTTP access configuration](docs/http-access.md).
Employee memory and authority remain independent of the transport. Declared schemas,
structured success and genuine tool failures are covered by #677's SDK and
Geologist boundary checks; see [tool result compatibility](docs/ARCHITECTURE.md#tool-contracts-and-result-compatibility).
Actual issuer/TLS deployment, source rights, review and reference qualification
remain with their owning adapters and acceptance checks.

Analysis tools preserve zero confidence and report missing/invalid scores as
null with an explicit status. Existing four-argument factory calls retain raw
numbers with an undeclared scale; an optional fifth argument declares validated
units. Consumers must check status/scale before using a score. See
[confidence metadata and role compatibility](docs/confidence-metadata.md).

## Configured TypeScript client connections

`loadMCPClientConnection(endpoint, prefix)` reads a dedicated private bearer
file named by `<PREFIX>_MCP_ACCESS_TOKEN_FILE`, validates HTTPS or loopback HTTP,
and normalizes historical bare local URLs to `/mcp`. It denies redirects and
limits decoded response bytes to 1 MiB. `discoverMCPTool` reads a fresh catalog
with a 32-page limit. `mcpCommandFailure` emits safe permanent categories without
copying server messages or secret-bearing causes. Hosts may use these helpers
for a separately configured TypeScript client; ADK/Python employees use the
independent Python client below.

Failed tool results and uncertain failures after dispatch stop automatic retry.
`input_required` requires reviewed input; the connection does not automatically
answer it. Model credentials, employee context and business review authority
remain separate from MCP access.

## Python employee transport

[python/](python/README.md) builds the separate `shaleyeah-mcp-client` wheel.
It provides configured Streamable HTTP, credential references, schema/results,
safe typed failures and bounded setup retries without repeating dispatched tools.
It does not import ADK, domain logic or this TypeScript SDK. All fourteen employees declare the client and use its shared configuration loader. Role
workflow qualification remains separate from wire compatibility.
See its package-local checks, wheel-isolation and actual-Geowiz controls.

## Reference model bindings

Geologist and Geowiz run on the model that the operator configures: a vendor API, the
customer's cloud, or a local or internal server. Profiles use fixed model IDs,
private owner-scoped credential references, bounded calls and independent judge
configuration. Geologist remains Stand-alone Agent with Progressive Disclosure
(Skills); provider configuration adds no orchestration or approval authority.
Missing/unsupported configuration and synthesis failures are explicit errors.
`credentialResolverFromConfig` resolves those references from private files, Vault,
the OS keychain or cloud identity; see [credentials](../docs/credentials.md).
See [configuration and offline qualification](../docs/model-providers.md).

## Correlated employee events

The TypeScript SDK depends on portable contracts 0.3.0 and exports `EventEmitter`,
`EventExportError`, `createJsonlSink`, `loadJsonlEmitter`, `bindMCPEvents` and
`MCPCorrelationError`. Supply a trusted emitter through `MCPServerConfig.events`
or factory runtime options to record tool dispatch/completion. The binding rejects
foreign/missing metadata before dispatch; the success schema is checked before
a successful event. Required audit failure blocks before execution and reports
uncertain effects afterward. Operational stdio messages use stderr; stdout remains
MCP frames. [Employee events](../docs/employee-events.md) explains private setup,
redaction, optional sinks and measurement limits. HTTP/source authorization audit
remains an independent requirement.

## Employee helpers

The independently installable [Python employee helpers](employee/README.md) own
scoped context, configured providers, metadata events, optional native ADK state
and protected review continuation. Role factories supply persona and tools.
The TypeScript SDK now shares the durable review store, owner-only JSON reader
and installed qualification launcher; role adapters own action, destination,
source interface and exact candidate validation.

`openSourceImport` and `runSourceImport` are the shared parts of a command that keeps
published files as one private source. The server passes its connector runtime and says
what to keep.

Private file reads check the configured byte ceiling and file ownership, private
mode and link identity before reading. The buffer follows the observed file size
with one extra byte to detect growth. Exact byte count and modification/change
times are checked again before strict UTF-8 decoding. Each call opens and reads
the current file; a generous permitted ceiling does not allocate that entire
amount for a small configuration lookup.

Review preparation accepts an optional cancellation signal. It propagates to
source reads and is checked before the packet transaction, so a timed-out
request cannot create a late successful checkpoint.
