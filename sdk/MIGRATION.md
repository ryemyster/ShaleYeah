# SDK migrations

Each breaking `@shaleyeah/sdk` release lists what it removed and what to use
instead. The newest release is first.

## 0.5.0: `callLLM` removed

Econobot was the last server that used `callLLM` (#866). It called Claude only and could read
`ANTHROPIC_API_KEY` from the environment. `callLLM` and `LLMCallOptions` are gone, without a shim.

| Removed | Use instead |
| --- | --- |
| `callLLM`, `LLMCallOptions` | `loadHostModels` for the host's model, then `writeReviewerNote` for a note, or `createModelRuntime` for any other answer |

## 0.5.0: unused shared model and helpers removed

A review of the shared code (#1039) removed exports that no server, employee or
connector called. This is a breaking API change without a compatibility shim.

| Removed | Use instead |
| --- | --- |
| `FormationSchema`, `Formation`, `EconomicsSchema`, `Economics`, `ProductionSchema`, `Production`, `RiskProfileSchema`, `RiskProfile`, `DecisionSchema`, `Decision`, `WellAnalysisContextSchema`, `WellAnalysisContext`, `CanonicalSection` | The records in `@shaleyeah/contracts`, or the schema of the server that owns the result |
| `GeologicalAnalysis`, `EconomicAnalysis`, `DeclineCurveAnalysis`, `InvestmentDecision`, `MarketResearch`, `RiskAssessment`, `MCPAnalysisResult`, `InvestmentCriteria`, `BidStrategy`, `PortfolioFit`, `AnalysisInputs`, `PortfolioAsset` | The output schema that each tool publishes |
| `ServerUtils` | Return your own typed result. Its confidence formula had no measured basis |
| `editDistance`, `fuzzyMatch` | Nothing. Compare identifiers exactly. A similar name is not proof of the same well |
| `checkMutualExclusivity`, `buildMutualExclusivityError` | A Zod schema that allows only one of the inputs |
| `ToolResponseEnvelope`, `wrapWithGuiUrl` and the `DASHBOARD_BASE_URL` setting | Nothing. There is no dashboard to link to |

## 0.5.0: model profile types cover more providers

Model profile 0.2.0 (#816) widens the exported types. Running code and 0.1.0
configuration files behave as before, but TypeScript code that reads a profile may
need a change:

- `ModelProfile` is now a union of the 0.1.0 and 0.2.0 shapes. Check
  `profile.version === "0.2.0"` before reading `deployment`, `residency` or `trust`.
- `credentialRef` can be `null`, for a model server on the same machine.
- `ModelProfile["provider"]` has seven values. Do not treat "not Gemini" as Claude.
- `createModelRuntime` throws a `capability` error at creation when no adapter is
  installed for the provider.

## 0.5.0: file-integration placeholders removed

`@shaleyeah/sdk` 0.5.0 removes the file-integration layer that every MCP server
created but none used (#813). This is a breaking API change.

**What changed**

- `MCPServer` no longer creates a `fileManager` property.
- The public exports `FileIntegrationManager`, `FileFormatDetector`,
  `FileMetadata`, `ValidationResult`, `ParsedFileResult` and `FileFormatSupport`
  are gone.
- The internal LAS, GIS, Excel and SEG-Y parsers that only that layer called are
  deleted, together with their `@turf/turf`, `exceljs`, `shapefile` and `xml2js`
  dependencies.

**Why**

The layer recognized file extensions but returned placeholder records for most
formats (for example "Parser not implemented"). Recognizing a file is not the
same as reading it correctly, and a placeholder that looks like data can end up
in a geological or financial answer. The reviewed path is safer and already in
use.

**What to use instead**

| Previous API | Current boundary |
| --- | --- |
| `server.fileManager.processFile(...)` | Read source evidence through `@shaleyeah/connectors` (`createConnectorRuntime` plus an installed adapter). The runtime checks the grant, hash, revision and declared format, then hands the tool a verified local snapshot. |
| `FileFormatDetector` | The connector source declaration names the format (`las`, `csv`, ...). The runtime rejects bytes that do not match it with `conflicting_evidence`. |
| SDK LAS parser | Geowiz keeps its own reviewed LAS 2 parser (`servers/geowiz/src/tools/las-parse.ts`). Other servers add a format only as a reviewed format profile. |
| GIS, Excel and SEG-Y parsing | No supported replacement yet. The Geologist's format decision (#852) records which formats return and how each is qualified. Until then, tools return `unsupported_capability`. |

There is no compatibility shim. External consumers that used these exports should
keep their pinned 0.4.0 artifact until they have moved to the connector runtime.

## 0.4.0: obsolete employee runtime removed

`@shaleyeah/sdk` 0.4.0 removes the custom TypeScript employee runtime exported by
0.3.0. This is a breaking API change. It removes the loop, process-local context,
runtime/endpoint facade, old manifest/configuration records, polling/compensation
helpers and generic file wrapper after their repository consumers migrated.

A repository audit does not establish whether an external application uses these
exports. External consumers should keep their existing pinned 0.3.0 artifact or
checkout until they have migrated and tested their own application. This change
does not publish an npm package or remove an existing registry version.

### Choose the supported boundary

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
qualified review/source helpers, identifiers and schemas remain supported.
(0.5.0 later removed the unused file parsers and `callLLM`; see above.)
Provider configuration and paid/live execution remain separate decisions.

### Removed public exports

The following complete list covers runtime values and TypeScript-only interfaces
and aliases. There is no compatibility shim in 0.4.0.

#### `contracts.ts`

`AgentAutonomyLevelSchema`, `AgentAutonomyLevel`, `ToolTypeSchema`, `StandaloneToolType`, `ModelRequirementSchema`, `ModelRequirement`, `ApprovalModeSchema`, `ApprovalMode`, `AgentPersonaSchema`, `AgentPersona`, `AgentProviderRequirementSchema`, `AgentProviderRequirement`, `AgentToolManifestSchema`, `AgentToolManifest`, `ToolChainSchema`, `ToolChain`, `AgentManifestSchema`, `AgentManifest`, `ModelBindingSchema`, `ModelBinding`, `EvalPolicySchema`, `EvalPolicy`, `HitlPolicySchema`, `HitlPolicy`, `MemoryPolicySchema`, `MemoryPolicy`, `McpServerConnectionSchema`, `McpServerConnection`, `DataConnectorSchema`, `DataConnector`, `AgentRuntimeConfigSchema`, `AgentRuntimeConfig`, `DiscoveryLevel`, `AgentHealth`, `HumanApproval`, `HumanApprovalChallenge`, `EvalResult`, `SessionIdentity`, `AgentExecutionRequest`, `AgentExecutionMetadata`, `AgentExecutionResult`, `AgentRuntime`, `AgentDiscoverySummary`, `AgentToolSummary`, `AuditLogEntry`, `AuditLogger`.

#### `async-job.ts`

`AsyncJobPollResult`, `AsyncJobPoller`, `ASYNC_THRESHOLD_MS`, `ASYNC_POLL_INTERVAL_MS`, `defaultAsyncJobPoller`.

#### `runtime.ts`

`StandaloneToolHandlerContext`, `StandaloneToolHandler`, `LocalAgentRuntimeOptions`, `LocalAgentRuntime`, `redactSensitive`.

#### `compensation.ts`

`CompensationFn`, `CompensationRegistry`.

#### `context-store.ts`

`ContextStore`.

#### `agent-loop.ts`

`AgentTaskLoopOptions`, `runAgentTask`, `buildAgentTranscript`, `parseAgentJsonResponse`.

#### `file-utils.ts`

`FileUtils`.

#### `service.ts`

`AgentEndpointContract`, `LocalAgentEndpoint`.

### Build and package behavior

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
