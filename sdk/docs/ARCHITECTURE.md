# Architecture — @shaleyeah/sdk

The package owns its TypeScript build settings. Its runtime archive contains
built modules/types, license and the migration guide, with declared portable contract dependencies.
The [reference extraction proof](../../docs/reference-packages.md) compiles the
tool against packed helpers and tests installed consumers outside the checkout;
it uses no SDK source links. The [migration guide](../MIGRATION.md) records each break of the public API.
The build replaces this package's complete dist directory, including output for deleted sources.

## Role in the two-tier system

```
ADK/Python employee ── MCP ── TypeScript tool server
                                     │
                              @shaleyeah/sdk
                                     │
                             @shaleyeah/contracts
```

Current TypeScript MCP servers use these helpers. ADK/Python employees call tool servers through MCP. Portable employee
business records live in [`contracts/`](../../contracts/README.md), which can be
installed independently of this SDK.

## Module topology

```
sdk/src/
├── index.ts               Public API — exports supported SDK helpers
├── types.ts               Pages of results and parsed well logs
├── mcp-server.ts          MCPServer base class — all servers extend this
├── mcp-http-requests.ts   Internal bounded, stateless HTTP exchange lifecycle
├── mcp-http-access.ts     Internal verified HTTP identity/scopes/audit/context boundary
├── server-factory.ts      ServerFactory — bootstraps an MCPServer from config
├── confidence-metadata.ts Internal score availability/range/declared-scale validation
├── identifier.ts          One spelling for a name that a model wrote in another way
├── employee-tools.ts      Tools that every employee's server offers in the same way, with limits and safe refusals
├── credentials.ts         Resolves references to keys, by owner. Configuration never holds a key
├── model-profiles.ts      Which model runs a role, and where
├── model-adapters.ts      One adapter for each provider family
├── model-provider.ts      One profile, one bounded request at a time
├── synthesis-runtime.ts   A server's optional model, and its unreviewed note for the reviewer
├── scripted-models.ts     Models with made-up answers, for tests of a server
├── employee-review.ts     Exact reviewed private operation and recovery boundary
├── review-command.ts      The enrolled reviewer's command
├── shared-work.ts         Approved work that a reviewer gives to one other employee: its format and its checks
├── autonomy.ts            What an owner's policy may approve, and what always needs a person
├── autonomy-options.ts    The private settings for such a policy
├── scorecard-gate.ts      Asks the installed scorecards whether a version may use a policy
├── qualification.ts       Installed configured qualification launcher
├── verifier-process.ts    Internal: runs an installed check without a shell, keys or unbounded output
├── local-binding.ts       Opens a server's private configuration: rights, people, sources, review and records
├── bound-source.ts        Proves that an input is exactly the source that a task names
├── task-sources.ts        Reads all sources of a task, and gives out a result only while they are current
├── quote.ts               Finds the exact words that a citation names, with their bytes and hash
├── source-import.ts       What every import of published data shares
├── eia-series.ts          Reads the series that the EIA API answers, for every role that uses them
├── published-table.ts     Reads a published CSV table, and keeps the chosen rows and columns
├── private-json.ts        Bounded owner-only configuration reads
├── mcp-client-connection.ts  Connects a command to a server with a private credential
├── mcp-events.ts          Joins a request to the employee's events
├── events.ts              Value-free correlated event export
├── evidence-packet.ts     Documents with sections: quotes, answers to questions and the draft
└── errors.ts              RetryableToolError, PermanentToolError — error classification
```

## LLM calls

TypeScript consumers select configured models through `createModelRuntime`,
with explicit owner/profile/credential references and bounded provider calls.
Server code uses these SDK interfaces rather than constructing vendor clients directly.
`writeReviewerNote` gives a reviewer an optional, unreviewed explanation of a result.
ADK/Python employees select their own installed provider adapters.

Durable employee context belongs to the Python employee helpers. The TypeScript
SDK supplies the backend review, qualification, private-read and event boundaries;
it does not run an employee reasoning loop. Context and review contracts are
specified by [ADR 0002](../../contracts/docs/0002-context-lifecycle.md) and
[ADR 0003](../../contracts/docs/0003-authority-and-review.md). Their executing
implementations remain separate from MCP transport state.

## Transport modes (MCPServer)

`MCPServer` selects transport at startup:

- **stdio** (default): when `process.env.PORT` is not set
- **HTTP**: when `process.env.PORT` is set, with explicit `http.access`; each
  request receives a fresh protocol instance through the maintained SDK handler

All 14 Tier 1 servers inherit this boundary. Their HTTP launchers must supply
identity/scopes/audit configuration; setting a port alone fails before listening.
Factory constructors accept optional runtime HTTP/data-path settings. See
[configured access and verified handler context](http-access.md) and the
[Geowiz local launcher](../../servers/geowiz/docs/HTTP_ACCESS.md).

The SDK selects protocol 2026-07-28 with TypeScript server/client 2.6.0 and
Node adapter 2.1.3. HTTP uses `createMcpHandler`/`toNodeHandler`; stdio uses
`serveStdio`. Both explicitly reject the historical protocol profile. A plain
library upgrade would keep the old wire behavior, so clients must also pin
2026-07-28. See the [official migration guide](https://ts.sdk.modelcontextprotocol.io/v2/migration/support-2026-07-28.html).

HTTP requests carry their version, client capabilities and routing metadata.
The maintained SDK validates that envelope and header/body consistency. Our
access boundary separately verifies credentials, scopes and required audit
before dispatch. Client metadata cannot grant authority. Transport session IDs
are rejected. Domain stores, exact source handles, employee context and human
review remain owned by their existing durable adapters.

Each protocol instance receives the current tool/resource registry. Later
registrations are visible on subsequent discovery. `MCPServerConfig.http`
accepts `requestTimeoutMs`, `maxConcurrentRequests` and `maxRequestBodyBytes`;
[deployment settings](DEPLOYMENT.md#environment-variables) specify bounds.
Incomplete bodies time out with 408. An operation deadline closes its own
exchange and signals cancellation without aborting another request. A possible
effect remains uncertain; transport closure never authorizes automatic replay.

Shutdown closes in-flight exchanges before draining the listener. Restart
creates a new handler. `PORT=0` chooses a local test port and `httpPort()` returns
it after startup. The health and configured metadata endpoints keep their
existing access rules. Optional MCP subscriptions, MRTR and task extensions are
not selected role workflows; canonical employee input/review records retain
their own business meaning.

`mcp-stateless.test.ts` and `mcp-http-lifecycle.test.ts` cover no-handshake calls,
separate instances, capacity/deadline/body bounds, explicit legacy rejection,
dynamic discovery and restart. Access, tool-contract, employee-event and
provider-cancellation controls exercise the actual modern client/server path.
These controls do not certify professional findings or a deployment target;
reference and fleet qualification retain their owning gates.

## Tool contracts and result compatibility

`MCPTool` and `ServerToolTemplate` share one definition. Factory registration
preserves the full Zod input object, optional success `outputSchema`, title,
annotations and `_meta`. The pinned SDK advertises and validates those schemas;
strict-object constraints are retained. Annotations are untrusted behavior
hints and do not grant identity, source access or approval.

| Handler result | MCP representation |
| --- | --- |
| Declared success output schema | Raw handler object in `structuredContent` and matching JSON text; the advertised schema validates that object |
| Existing `success: true/false` or recognized `error_type`/`error` record | Preserve its envelope instead of wrapping it in another success; failures set `isError: true` |
| Raw output without an output schema | Retain the existing `success`/`data`/metadata envelope, plus matching `structuredContent` |
| Thrown tool failure | JSON error details and `isError: true`; native retry classification is retained |
| Failure for a tool declaring a success schema | JSON error text and `isError: true`, with no success `structuredContent`; the pinned generic client otherwise validates the error against the success schema |

The compatibility text is generated from the same serialized object as structured
success. Analysis/file factories pass supported returned failures through before
adding analysis/data metadata. A `partial` domain status remains partial; MCP
invocation completion is not completed or accepted employee work.

Migration: factory analysis/file outcomes previously appeared beneath an extra
outer `data`. Read their preserved `analysis`/`data` and metadata directly now.
The three remaining TypeScript clients and nine other Python wrappers read the
retained `content` blocks without assuming that nesting in source. They are not
qualified fleet clients: owners in the [migration ledger](../../docs/legacy-migration-ledger.md)
must adopt validation/status handling before release. The Geologist wrapper
validates the selected tool, preserves structured evidence, rejects conflicting
JSON text and retains a documented text-only legacy path when no output schema
is advertised. It now delegates those checks and configured credential/protocol
handling to the installed [Python client](../python/README.md); the other role
owners remove their copies when adopting it.

`tests/mcp-tool-contract.test.ts` uses real HTTP MCP clients and the factory to
check schemas, strict input, discovery metadata, typed/raw success, partial
output, thrown/returned/XOR errors and file helper outcomes. Synthetic output
schemas prove boundary support, not the accuracy or completeness of every
Geowiz domain schema; #671/#674 qualify the actual reference tools and employee.

Analysis confidence metadata distinguishes `available`, `unavailable`, `invalid`
and `unscaled` values. Zero is preserved; missing/invalid values are null, with
no score fabrication or inferred scale conversion. The optional trusted factory
declaration supplies `unit_interval` or `percentage`; legacy callers retain
raw supported numbers with a null scale. See
[confidence compatibility and the 47-call inventory](confidence-metadata.md).
These fields do not provide professional qualification or action authority.

## Error classification

`errors.ts` exports `RetryableToolError`, `PermanentToolError`,
`classifyToolError` and `isToolFailure`. Native error classes take precedence over
the retained legacy message classifier; factories and direct registrations use
the same classification. Supported failure records use `success: false` or a
known `error_type` with an error payload. These labels inform recovery; they do
not establish permission or idempotency for retries:

```typescript
throw new RetryableToolError("LLM timeout");   // agent sees error_type: "retryable"
throw new PermanentToolError("Invalid input");  // agent sees error_type: "permanent"
```

## Source files

The SDK does not read or parse source files. A server reads evidence through
`@shaleyeah/connectors`, which checks the grant, hash, revision and declared
format before handing the tool a private local snapshot. Each server owns the
parser for the formats it has reviewed (Geowiz: `servers/geowiz/src/tools/las-parse.ts`).
The unused `FileIntegrationManager`/`FileFormatDetector` layer and its parsers were
removed in 0.5.0 (#813); see [MIGRATION.md](../MIGRATION.md).

## Orchestrator connection

The SDK has no dependency on the optional coordinator. Standalone employees and tools work without it. Coordinator authority and the later pilot are tracked in #675/#676; portable handoffs use the independent business contracts.

## Reference model bindings

Geologist and Geowiz use explicit Gemini or Anthropic profiles, fixed model IDs,
private owner-scoped credential references, bounded calls and independent judge
configuration. Geologist remains Stand-alone Agent with Progressive Disclosure
(Skills); provider configuration adds no orchestration or approval authority.
Missing/unsupported configuration and synthesis failures are explicit errors.
See [configuration and offline qualification](../../docs/model-providers.md).

## Employee event boundary

`events.ts` owns serialized async export and private JSONL. `mcp-events.ts` binds
native MCP correlation to a separately trusted emitter and verified HTTP principal.
`mcp-server.ts` records start before dispatch, validates successful outputs, and
records failure without exception prose. Each emitter has its own stream/sequence;
run/trace/scope/task revision and causal parent/span IDs link producers. The
[portable event contract](../../docs/employee-events.md) supplies bounded metadata
and redaction; no role, ADK or SIEM dependency enters that contract.

## Shared employee and review adapters

`sdk/employee` is an independently installable Python helper package. Geologist
and Reporter retain their role factories while using scoped state, providers,
events and native adapters from that package. It imports no employee brain.
TypeScript `employee-review.ts` shares exact revision/authority/qualification
state and SQLite continuation. Role-owned adapters bind schemas, scopes, sources,
action/destination and candidate checks; no model argument selects those adapters.
