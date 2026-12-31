# Changelog — @shaleyeah/sdk

All notable changes to this package.

## [Unreleased]

- #1179: `readableAmount` and `readablePercent` write a number as a person or a model reads it: 1,778,088 and 15.5%. Econobot and Risk Analysis use them. A packet for a review keeps the exact values.

- #1372: the HTTP server under `@modelcontextprotocol/node` is `@hono/node-server` 2, because version 1 has a known vulnerability (GHSA-rmxm-3fg6-px4f). We do not use the affected part, `serveStatic`. Nothing changes in how a tool server is started or used.
- #1177: `TaskSourceService` hands the role's `refuse` a second value, `help`: the revision of the task for `revision_mismatch`, and its sources for `source_not_supplied`. Only a caller who works on this task and has the scopes of the role gets it. Curve-smith shows it; the other servers ignore it until they take it over.

- #1176: `unmeasuredNumbers(written, known)` names the numbers of a text that no measured value gives, also not rounded or in percent. Geowiz tells the reviewer of a finding about them.

- #965: a reviewer can share saved work with one other employee (`share REVIEW_ID EMPLOYEE_ID NEW_FILE`, and `EmployeeReviewWorkflow.share`). The file holds the work, its task, the request and the decision, and says whether a person or a policy approved it. `parseSharedWork` reads it, and refuses work that was changed or that its decision does not approve.
- #1187: `unsupportedNumbers` names the numbers of a text that stand nowhere in what is known, so that a reviewer sees them. The Reporter uses it too, in place of its own copy. A thousands separator changes no value.
- #1186: a quote is found if only the white space differs, for example a line break that a model wrote as a space. What is kept is the text as the source has it, with its position and hash. Every word, letter and mark still has to be the same. This was the cause of 24 of 27 refused drafts in a rehearsal, and it reaches the seven servers that quote documents.

- #954: a role can say with `mayBeUnread` which failed reads of its further inputs are a result of its own. `load` lists them in `unread`. A missing right and the inputs that the role names always stop the work. QA uses it.

- #955: a table import can keep rows whose amount is blank or withheld, exactly as published (`keepUnreported`). For a role that checks data.

- #974: add `projectDocumentSchema`, `quotedDraftSchema`, `quotedProposalSchema`, `calendarDay` and `quotedProposal` in `EvidencePacketService`, for roles that answer with quotes alone. Infrastructure and Decision had their own copies.

- #974: a section whose text holds half a character is refused with `invalid_source_text`, and a citation of it with `invalid_citation`. Turned into UTF-8, it would become a replacement character, and a quote of that character would seem to stand in the source. The check came from Decision, and now protects every server that quotes documents.

- #944: the check that keeps secrets out of sources and results also finds a key that is written with JSON escapes (`\u0061`) or percent signs (`%61`). It came from Research, and now protects every server that uses `openLocalBinding` or an import.

- #944: `employeeEvidenceTools` takes the fields that name a section, so a server whose documents are no numbered evidence offers the same two tools. Research uses it.

- #1183: add `withDecimals`, which writes the calculated values of a result as exact decimals for an employee who reads them.

- #1183: a refusal says what there is. `evidence_unavailable` lists the documents and sections of the task, and `invalid_proposal` names the answer and the questions that the task has. Add `unknownQuestion` for a server with its own form of an answer. The codes are unchanged.

- #1222: add `evidenceValues`, the shapes of an ID, a text and an exact amount in the operator's files, and `overview` in `EvidencePacketService`, the first thing that an employee reads. Drilling, Development and Infrastructure use them.

- #1221: add `EvidencePacketService`, `employeeEvidenceTools`, `attachProposal`, `checkCitation` and `evidenceDraftSchema`, for a server that reads documents with sections and drafts from quoted words. Three servers had their own copies. Add `importPublishedTable`, the whole import of a published table, and `describePublicRecords`, which Title had. A selection can name the `table` of an archive that holds several.

- #905: add `collectEiaSeries`, the reader of EIA's price and gas series that the Economist had. The Market Analyst uses it too.

- #1197: add `draftedReview` and `DraftedReviewWorkflow`, the review of work that a server drafts itself, `draftedWork`, the frame around such work, `serveLocalHttp`, the start of a server for one enrolled employee, and `tableImportFields`. Six servers had their own copies.
  - `TaskSourceService` takes settings of the role's own, and checks the settings of a task for secrets.
  - `writeReviewerNote` gives up after 20 seconds with `too_slow`, because an employee waits 30 seconds for the whole answer.

- #1166: `openLocalBinding` accepts settings without `maxSourceAgeSeconds`, for a server whose connector configuration already states how old a source may be. Nothing changes for the others.

- #892, #902: a role can declare with `asksPerson` that a piece of work asks its reviewer to decide something. No approval policy covers such work, and the reason is `open_questions`.

- #896: add `employeeQueryTool`, which declares a tool of a role: it checks the arguments, knows who asks and answers a refusal with its code. Title and Legal had the same copy.

- #885: `collectTable` reads any table format that a role gives it, and can drop rows that an agency published twice.

- #884, #894: add `TaskSourceService`, the base of a server's service. It reads the sources that a task names, checks before every answer that the task, the rights and the sources are still current, and pages a text by whole characters. `locateQuote` finds the exact words of a citation. `openLocalBinding` returns `currentSources`, which is what the service asks before every use. Title and Legal each had a copy.

- #875: add `createBoundSourceReader`, which proves that an input is exactly the source that a task names: scope, revision, hash, age and secrets. Curve-smith, Econobot and Risk Analysis had their own copies.

- #875: add `collectTable`, `tableSelectionSchema`, `readTextTable` and `importTable`, for the import of published tables. They were part of Econobot. `csv-parse` is a new dependency.

- #874: add `openLocalBinding`, which reads a server's private configuration, checks the current rights, and connects its sources and its review. A server states only what is particular to its role. Every setting is fixed while the server runs, unless the role names it in `mayChange`. Curve-smith, Econobot and Risk Analysis had their own copies.

- #1116: the documents describe version 0.5.0. They no longer name `LLMClient` or `ANTHROPIC_API_KEY`, list every module, and say which tools add confidence metadata.

- #872: `localBindingFields.review` accepts `autonomy`, `reviewFiles` names the files behind a review, and `localReviewOptions` connects them. Servers no longer do this themselves.

- #868: `bindsExactWork` accepts a context with skills and earlier conversation turns. Before, Curve-smith refused every submission that was not made in the first question of a conversation.

- #867: add `createEmployeeToolAnswer` (time limit, cancellation and safe reason of an employee's tool), `employeeSourceTools` and `employeeReviewTools`. Curve-smith and Econobot had their own copies.

- #866, breaking: delete `callLLM` and `LLMCallOptions` ([how to move](MIGRATION.md)). Add `writeReviewerNote`, the optional unreviewed note that Curve-smith and Econobot share, and `@shaleyeah/sdk/scripted-models` for tests of a server that uses a model.

- #865: add `openSourceImport`, `runSourceImport` and `sourceImportFields`, the shared parts of a command that keeps published files as one private source: account, grant, audit, terms, secret check and writing once.

- #862: add `autonomyConfigSchema` and `createAutonomyOptions`, the private settings behind an owner's policies. A policy's limit on a field in a list has to hold for every entry. Before, such a limit always sent the work to a person.

- #859, #860, #861: add `runReviewCommand`, the command line of the enrolled reviewer, `recalledOwnFindings` and `bindsExactWork`. Servers no longer need their own copy.

- #856: add `loadHostModels` and `loadSynthesisRuntime`, which give a server its optional model and credential resolver from the host's private files, and `verifyModelOwner`. They replace Geowiz's own start-up code.

- #854: add `sourceAccessEvents`, which records what a connector runtime reports as employee events; `preparePrivateDirectory`; and `localBindingFields` and `openLocalRecords`, the configuration, audit file and secret check that locally run servers share. They replace copies in the servers.

- #1063: the Claude adapter lets the model choose `submit_result` and asks for it in the instruction, because current Claude models refuse a forced tool. Only a completed call counts as a result.

- #1044: update `@anthropic-ai/sdk` to 1.23.0 and `@google/genai` to 3.12.0. Requests to Claude use API version 2026-10-21 and send the key as `Authorization: Bearer`. What the requests ask is unchanged. A Gemini request still uses the API version that the adapter names.

- #1039, breaking: remove exports that nothing called: the second domain model (`canonical-model.ts`), twelve result types, `ServerUtils`, `fuzzyMatch`, `editDistance`, the mutual-exclusivity helpers, and `wrapWithGuiUrl` with its `DASHBOARD_BASE_URL` setting. [MIGRATION.md](MIGRATION.md) lists each one.

- #831: a scorecard check that answers and exits at once is no longer reported as unavailable. It has no input, so it now gets no input channel to break.

- #852: a review can rest on a binary source, such as a map database. The packet names its size and hash instead of its text, and the hash still ties the review to those exact bytes.

- #1021: `inspect` lists `sourceAges`, the date and age of each source, for the reviewer.

- #831: `EmployeeReviewWorkflow` can let an owner's policy approve work, through the new `autonomy` option, `setAutonomy` and `reviewLater`. A role allows it by declaring `consequence: "private-record"`. New exports: `decideAutonomy`, `policyApprover`, `approvingPolicy` and `createScorecardGate`. Receipts can have `approver`, `policyRef` and `waitsForPerson`, and `outcomes` says whether a person or a policy decided. Nothing changes without the option.

- #826: `draftRefs` also leaves out lessons, which the reviewer sees listed.

- #834: add `EmployeeReviewWorkflow.outcomes`, which gives an enrolled reviewer the state, decision, times and measurements of every review, without content. It still knows the decisions after `purgeExpired`.

- #820: the shared review workflow accepts a draft whose context lists skills or earlier conversation turns, and shows them to the reviewer. New helper `draftRefs` returns the working records that a draft may rest on.

- #1024: an OpenAI-compatible server that refuses JSON-schema output gives the error code `capability` instead of `provider`.

- #1023: update `@modelcontextprotocol/server` and `client` to 2.6.0 and `node` to 2.1.3. No API change. OpenTelemetry, which the libraries now install, stays off.

- #819: the credential resolver accepts an unencrypted private key, for the `source` purpose only. Model endpoint checks now use the address rules in `@shaleyeah/contracts/network`; their results are unchanged.

- #816: split `model-provider.ts` into `model-profiles.ts` (rules) and `model-adapters.ts` (one adapter per family). Add profile 0.2.0, Gemini on Vertex AI and an OpenAI-compatible adapter with private CA and client-certificate support. `ModelProfile.credentialRef` can be `null` for a local server, `PublicModelProfile` omits `trust`, and `ModelMetadata` gains optional `residency`. `createModelRuntime` now rejects a provider without an installed adapter at creation. Adds `google-auth-library` as a direct dependency; it was already installed through `@google/genai`.

- #815: add `credentials.ts`: `createCredentialResolver`, `credentialResolverFromConfig`, file/Vault/keychain/Google identity adapters, and `modelCredentialResolver`/`connectorCredentialResolver`. Model profiles accept `identity:` references.

- #984: `noExplicitAny` is an error except in `src/mcp-server.ts` and `src/server-factory.ts` (Zod runtime interop) and the baselined `tests/model-provider.test.ts`; cognitive complexity (max 15) is reported and existing functions are recorded in `maintainability-baseline.json`.

- **Breaking 0.5.0 API (#813):** remove `FileIntegrationManager`, `FileFormatDetector` and their record types, the `MCPServer.fileManager` property, and the LAS/GIS/Excel/SEG-Y parsers only they called. No server used them and most formats returned placeholder records. Drop `@turf/turf`, `exceljs`, `shapefile` and `xml2js`. `MIGRATION.md` lists the replacements (connector runtime plus server-owned reviewed parsers).

- **Breaking 0.4 API (#692):** remove the complete unused custom employee runtime and its 66 exported values/types after native role adoption; publish the exact retirement/replacement list in MIGRATION.md. Remove displaced tests/worker and manifest script. Clean only this SDK output before compiling and inspect real packed artifacts; preserve supported MCP, model, domain, error, event, private-file and review APIs. No registry publication is performed.

- #690: Retire the final Investment generic-wrapper test registry and bind it to required native-role ownership. Preserve shared stateless protocol, credentials, transport, events and result controls; role-specific named-tool/external-peer/review qualification belongs to Investment. No public SDK runtime API is removed here; #692 owns that disposition.

- #689: Move Infrastructure from obsolete callable-wrapper parity to its employee-owned named-tool/external-peer qualification. Add a regression binding the remaining SDK wrapper registry to actual CI owners; preserve shared protocol/authentication controls.

- #788: size private-read buffers from the observed file length plus one byte,
  preserving the configured cap, growth detection, ownership/mode/link checks,
  final snapshot metadata and strict UTF-8 decoding. Add allocation-scaling and
  concurrent-growth regressions; every call still reads the current file.

- #681: remove the last Reservoir-only TypeScript private-client access/no-replay matrices after migration to the installed Python client. Its credential, failed-result and no-replay regressions remain in the independently installed client tests. Shared compatibility runtime/API deletion remains #692.

- #542: propagate optional prepare cancellation to source reads and reject a cancelled request before the review packet transaction. Existing callers retain the same signature behavior.

- #722: delete the unsupported anonymous JSON-RPC job poller; retain an explicit failed default and trusted injected polling compatibility until #692.

- #722: complete the retained TypeScript connection sweep with private MCP credential files, bounded discovery and 1 MiB responses, redirect refusal and safe permanent post-dispatch/tool-failure errors; preserve all three role brains until their owning employee migrations.

### Changed

- #722: SDK 0.3.0 selects MCP 2026-07-28 through maintained TypeScript server/client and Node adapters. Replace hidden HTTP sessions with bounded authenticated exchanges, preserve schema/error/trace/cancellation and business review boundaries, and explicitly reject unsupported historical protocol clients.

- #541: add the independently installable Python employee runtime and extract TypeScript durable review/qualification/private-file helpers behind trusted role adapters. Require role-bound context and action validation; preserve Geowiz interfaces through its facade.

- #674: own TypeScript build configuration and allowlisted built/types/license runtime archive. Actual clean Geowiz source/installed consumers use versioned packed dependencies without SDK source symlinks or root configuration. Preserve public runtime APIs until their owning migration/deletion work.

- #574: SDK 0.2.0 adds portable contract-backed event emitters, private JSONL settings/export, trusted native MCP correlation and truthful start/completion/failure events. Validate successful tool output before completion; keep stdio operational messages on stderr and remove raw thrown-error prose.

### Changed

- #669: explicit Gemini/Anthropic profiles across Geologist reasoning and Geowiz formation synthesis, private credentials, capability/limit checks, provider receipts and independent judge configuration. Remove reference vendor defaults and fabricated synthesis fallback; offline native ADK/MCP conformance preserves role tools and save confirmation.

### Added

- **Independent Python MCP client** (#679) — `python/` builds `shaleyeah-mcp-client`, pinned to maintained MCP/HTTP/validation dependencies. Geologist installs it without TypeScript or monorepo-source imports. Configured secret references, schema/result preservation, bounded setup retries and safe typed failures are covered by isolated-wheel and real protected-Geowiz controls; no tool replay, professional acceptance or registry publication is implied.

### Documentation

- **Migration ownership** (#576) — linked SDK callers, public API compatibility,
  utility qualification limits and legacy execution-helper deletion gates from
  the README to the shared migration ledger. No runtime or export changes.

### Fixed

- **Configured MCP HTTP authority** (#678) — deleted anonymous/all-interface entry, required explicit local/remote identity and exact host/origin policy, checked per-request issuer/audience/expiry/ownership and per-operation scopes, bound sessions to principals and required redacted audit before dispatch. Added credential-free immutable handler context and injectable factory runtime settings. STDIO remains a process boundary; real IAM/TLS, source rights and protected domain grants remain separate qualification work.

- **Truthful analysis confidence metadata** (#710) — deleted the invented `0.85` fallback, preserved zero and declared positive scores, distinguished unavailable/invalid/unscaled values, and added optional trusted scale configuration without numerical conversion. Existing four-argument callers retain raw supported numbers; consumers must handle null/status/scale. Documented all 47 calls across 14 MCPs and their remaining role qualification owners; calculations and genuine failures are retained.

- **MCP tool schemas and genuine failures** (#677) — preserved full input/output schemas and discovery metadata through factory registration, emitted matching structured success/JSON text, removed the extra success-masking wrapper, preserved typed errors and recognized existing XOR/file/analysis failure records. Declared-success-schema failures retain JSON error text with `isError` for pinned generic-client compatibility. Existing raw-result compatibility and partial statuses remain; role schema/domain and access qualification are separate.

- **HTTP MCP session lifecycle** (#668) — replaced the shared stateful transport with independent protocol/transport instances, preserved tool/resource registrations, added bounded idle/request/capacity/body handling and DELETE/expiry/shutdown/restart cleanup. Real multi-client and lifecycle regressions include repeated-listener leak repair. Identity/authentication and result conformance remain #678/#677.

- **Fenced-JSON parser** (#571, CodeQL alert #51) — removed polynomial whitespace
  regexes in `runAgentTask` response parsing, preserved literal fence text in JSON
  values and added raw/fenced/large-response regressions. Updated ContextStore
  documentation to the portable lifecycle policy and optional retrieval adapters.

- **`LocalAgentRuntime.execute()` audits scope failures** (#403) — Scope rejections now call `this.audit()` before returning the `failed` result, so missing-scope events appear in the audit trail alongside HITL and eval failures.

### Added

- **Paginated Result — Arcade #31** (#450) — `PaginatedResult<T>` interface (with `data`, `cursor?`, `hasMore`, `totalCount?`), `encodeCursor(offset)`, `decodeCursor(cursor)`, and `paginateArray(items, options)` helper exported from `sdk/src/types.ts`. Cursor is a base64url-encoded numeric offset; `decodeCursor` returns `0` on any malformed input. `paginateArray` clamps `pageSize` to `[1, 100]`, defaults to `25`. 11 tests in `sdk/tests/paginated-result.test.ts`.

- **Identity Anchor — Arcade #35** (#449) — `SessionIdentity` interface (`userId`, `orgId`, `sessionId`, `roles`) added and exported. `AgentExecutionRequest` gains optional `identity` field. `AuditLogEntry` gains optional `userId` field. `LocalAgentRuntime.execute()` propagates identity to all audit call sites. `StandaloneToolHandlerContext` exposes `identity`. `MCPServer` now generates real UUIDs per session via `randomUUID()` (was `undefined`).

- **Dependency Hints — Arcade #14** (#448) — `AgentToolManifestSchema` gains optional `dependsOn: string[]` and `provides: string[]` fields on each tool entry. Non-breaking — tools without these fields are unchanged.

- **Tool Chain — Arcade #21** (#455) — `ToolChainSchema` exported from `@shaleyeah/sdk`. Optional `toolChains: ToolChain[]` field on `AgentManifestSchema`. Each `ToolChain` declares `id`, `description`, ordered `steps[]`, and optional `trigger` hint for the LLM. Non-breaking — manifests without `toolChains` are unchanged.

- **Mutual Exclusivity — Arcade #9** (#453) — new `sdk/src/mutual-exclusivity.ts` exports `checkMutualExclusivity(args, groups)` (returns error string or null) and `buildMutualExclusivityError(group, provided)` (returns `{error_type: "permanent", error, hint}`). `AgentToolManifestSchema` gains optional `mutuallyExclusive: string[][]` field for declaring XOR param groups in tool manifests. 10 unit tests in `sdk/tests/mutual-exclusivity.test.ts`.

- **Fallback Tool — Arcade #44** (#454) — `AgentToolManifestSchema` gains optional `fallbackTo: string` field. When a tool's `executeLoop` encounters a permanent failure (`retryable: false`), agents check this field and attempt the named fallback tool with the same args before surfacing an error. Successful fallback results are tagged `{ usedFallback: true, primaryTool }` in the conversation history.

- **HTTP transport mode for `MCPServer`** (#363) — `MCPServer` now selects `StreamableHTTPServerTransport` when the `PORT` env var is set at construction time, and falls back to `StdioServerTransport` otherwise. All 14 inheriting servers gain HTTP capability without any per-server code change. New public helpers: `isHttpMode()` and `httpPort()`. `initialize()` starts the Node.js HTTP server and binds on the configured port; `stop()` closes it cleanly.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- `MCPServer` base class (from `src/shared/mcp-server.ts`)
- `LLMClient` shared Anthropic SDK wrapper (from `src/shared/llm-client.ts`)
- `ServerFactory` bootstrap helper (from `src/shared/server-factory.ts`)
- `AgentManifest`, `AgentRuntime`, `AgentService` contracts (from `src/agents/`)
- `FileIntegrationManager`, `FileFormatDetector`, `FileUtils` (from `src/shared/`)
- Parser suite: LAS, Excel, GIS, SEGY (from `src/shared/parsers/`)
- Domain types: geological, economic, risk, market, investment (from `src/shared/types.ts`)
