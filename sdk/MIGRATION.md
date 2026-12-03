# SDK 0.4 migration

`@shaleyeah/sdk` 0.4.0 removes the custom TypeScript employee runtime exported by
0.3.0. This is a breaking API change. It removes the loop, process-local context,
runtime/endpoint facade, old manifest/configuration records, polling/compensation
helpers and generic file wrapper after their repository consumers migrated.

A repository audit does not establish whether an external application uses these
exports. External consumers should keep their existing pinned 0.3.0 artifact or
checkout until they have migrated and tested their own application. This change
does not publish an npm package or remove an existing registry version.

## Choose the supported boundary

| Previous API | Current boundary |
| --- | --- |
| Task loop and `LocalAgentRuntime` | Standalone ADK/Python employee packages use installed `shaleyeah-employee-runtime`, `shaleyeah-mcp-client` and `shaleyeah-evaluations` helpers. These are not a drop-in TypeScript runtime. |
| Old manifest/runtime/tool configuration schemas | Use `@shaleyeah/contracts` for portable business records. Agent/provider/host configuration belongs to its owning package and is distinct from those records. |
| Process-local `ContextStore` | Employees use the durable, scoped context implementation in `sdk/employee`, with current source rights, bounded retrieval and explicit reviewed sharing. |
| `LocalAgentEndpoint` | Connect to the configured MCP tool boundary with the supported client and explicit identity/scopes. The deleted facade did not implement a universal HTTP employee service. |
| Loop polling and compensation callbacks | Use the executing tool's declared capabilities and the existing durable review/recovery path. There is no default arbitrary job-status endpoint or generic compensation promise. |
| `redactSensitive` | Configure existing value-free events, private configuration readers and secret-aware sinks at the executing boundary. A recursive key-name mask is not an authorization or data-access policy. |
| `FileUtils` | Use `readPrivateJson`/`readPrivateText` for bounded private configuration. Use Node filesystem APIs for trusted local build data; protected work-product writes remain behind the owning tool's review and authority boundary. |

MCP servers/factories, typed failure handling, event export, model adapters,
qualified review/source helpers, identifiers, schemas and domain/file parsers
remain supported. `callLLM` remains available for its retained optional consumers;
provider configuration and paid/live execution remain separate decisions.

## Removed public exports

The following complete list covers runtime values and TypeScript-only interfaces
and aliases. There is no compatibility shim in 0.4.0.

### `contracts.ts`

`AgentAutonomyLevelSchema`, `AgentAutonomyLevel`, `ToolTypeSchema`, `StandaloneToolType`, `ModelRequirementSchema`, `ModelRequirement`, `ApprovalModeSchema`, `ApprovalMode`, `AgentPersonaSchema`, `AgentPersona`, `AgentProviderRequirementSchema`, `AgentProviderRequirement`, `AgentToolManifestSchema`, `AgentToolManifest`, `ToolChainSchema`, `ToolChain`, `AgentManifestSchema`, `AgentManifest`, `ModelBindingSchema`, `ModelBinding`, `EvalPolicySchema`, `EvalPolicy`, `HitlPolicySchema`, `HitlPolicy`, `MemoryPolicySchema`, `MemoryPolicy`, `McpServerConnectionSchema`, `McpServerConnection`, `DataConnectorSchema`, `DataConnector`, `AgentRuntimeConfigSchema`, `AgentRuntimeConfig`, `DiscoveryLevel`, `AgentHealth`, `HumanApproval`, `HumanApprovalChallenge`, `EvalResult`, `SessionIdentity`, `AgentExecutionRequest`, `AgentExecutionMetadata`, `AgentExecutionResult`, `AgentRuntime`, `AgentDiscoverySummary`, `AgentToolSummary`, `AuditLogEntry`, `AuditLogger`.

### `async-job.ts`

`AsyncJobPollResult`, `AsyncJobPoller`, `ASYNC_THRESHOLD_MS`, `ASYNC_POLL_INTERVAL_MS`, `defaultAsyncJobPoller`.

### `runtime.ts`

`StandaloneToolHandlerContext`, `StandaloneToolHandler`, `LocalAgentRuntimeOptions`, `LocalAgentRuntime`, `redactSensitive`.

### `compensation.ts`

`CompensationFn`, `CompensationRegistry`.

### `context-store.ts`

`ContextStore`.

### `agent-loop.ts`

`AgentTaskLoopOptions`, `runAgentTask`, `buildAgentTranscript`, `parseAgentJsonResponse`.

### `file-utils.ts`

`FileUtils`.

### `service.ts`

`AgentEndpointContract`, `LocalAgentEndpoint`.

## Build and package behavior

`pnpm build` cleans only this SDK's `dist` directory before compiling. A failed
compile returns a failure and cannot leave the previous build in that directory.
The package archive includes this migration guide and excludes retired compiled
JavaScript, declarations and source maps.

Regression tests inspect an actual packed archive and exercise retained exports
with declared dependency fixtures. Those fixtures are not independent-installation
proof. Existing required source, archive and wheel qualification across all
fourteen employees/tools supplies the independent consumer checks.

The retired task-loop JSON parser and its dedicated stress worker were removed
with the API they tested. Other parser, result, protocol, source, provider and
human-review controls remain in their owning packages. Historical changelog and
architecture decisions describe earlier versions; current integration guides use
the supported interfaces above.
