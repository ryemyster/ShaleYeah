# Changelog — @shaleyeah/quality-assurance

## [Unreleased]

- #1187: ten questions with what each answer needs, 19 answer cases, and `app/answer-rules.json` with what the Quality Assurance employee may never claim: that data is right or certified, that the published value is the right one, a changed rule, a repaired defect, and advice to buy. `docs/EVALUATIONS.md` has a table of every responsibility with its cases, and the results before and after.

- #1127: the documents name the skills, memory, policies and plain-language answers. The charter (`docs/ROLE.md`) says that it is the research from before the employee was built.

- #1090: remove `qa_backend_status`, which returned a fixed text, `triage_quality_result`, which asked a second model for a note about the result, and test helpers of code that is gone. `run_quality_tests` replaces `run_quality_checks`. `docs/TRIAL.md` is the checklist for the first real use.

- #962: with `QUALITY_ASSURANCE_POLICY_SAVES=enabled`, a disposition that the owner's policy approved is recorded without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #961: propose a lesson when the data owner gives the same correction on two tasks. It counts only after approval.

- #960: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #959: remember approved dispositions across tasks of an asset, with example settings. It is off until it is set up.

- #958: the procedures are three skills, loaded when a question needs one, and people get answers in plain language. JSON only if the request asks for it. An evaluation case with a published table is new; the seven others keep their outcome.

- #1007: use MCP servers that the owner attaches, through `QUALITY_ASSURANCE_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #957: `python -m app.service` serves the Quality Assurance employee to chat clients and applications, with example settings and a container image. It gets the task's sources before the first answer.

- #956: **breaking for operators:** the settings are `QUALITY_ASSURANCE_MODEL_CONFIG_FILE` and `QUALITY_ASSURANCE_EVENT_CONFIG_FILE`, and no longer `QA_EMPLOYEE_…`. Run on any qualified model of seven families, with keys from the credential resolver (`QUALITY_ASSURANCE_CREDENTIAL_CONFIG_FILE`, `QA_MCP_ACCESS_TOKEN_REF`). The bearer for the tools is `QA_MCP_ACCESS_TOKEN_FILE` and the address `QA_MCP_URL`. The model writes an action, a reason and who repairs: QA adds the result as it was observed. For a review QA's own draft is submitted; copying it as JSON is gone.

- #1116: document `QA_EMPLOYEE_EVENT_CONFIG_FILE`.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #542: native ADK role, BYO profiles and external MCP, own durable context, configured job-quality grading and exact human disposition supervision. Preserve FAIL/UNTESTED/ERROR and zero/count evidence; delete package/config/copied TypeScript loop/client/tests and stale workspace entry. Provisional fixture labels do not establish field accuracy or professional acceptance.

- #722: require dedicated private MCP credentials, normalize the configured route, bound discovery/deadlines/response bytes and deny redirects. Preserve successful content and stop automatic replay after uncertain dispatch or a genuine failed tool response.

- #722: pin the shared MCP 2026-07-28 profile and maintained client dependencies; preserve existing role/source/review behavior and migrate direct protocol fixtures and standalone checks.

### Added
- **QA employee charter** (#538) — researched the data-quality job, independent context, eight configurable rule dimensions, observed-result evidence, human review, primary-source connector patterns and future eval cases. Assigned false PASS/coverage/report behavior to #716 before employee adoption #542; no runtime or professional qualification is delivered here.

- **Initial package** (#376) — quality-assurance Tier 2 agent wrapping `@shaleyeah/server-qa` over MCP HTTP transport. Exports `qaAssuranceManifest`, `qaAssuranceConfig`, `createQAAssuranceRuntime()`, `createQAAssuranceEndpoint()`, and `callQAServerTool()`. Manifests 2 QA tools (`quality-assurance.run_quality_tests`, `quality-assurance.generate_quality_report`) with explicit model capability requirements, scopes, input schemas, and eval profiles. All tool handlers connect to qa-server via `StreamableHTTPClientTransport` at the URL in `AgentRuntimeConfig.mcpServers["qa-server"].url` (defaults to `http://localhost:3004`).

- **Layer 2 execution loop** (#376) — `runQAAssuranceTask(goal, options)` drives a multi-step QA task via the LLM. Accepts a natural-language goal, reasons about which qa-server tools to call, routes every tool call through `LocalAgentRuntime.execute()` (Permission Gate — HITL + scope checks fire on every step), and returns a synthesized answer. Accepts `runtime?: LocalAgentRuntime` (caller-managed lifecycle) and `onApprovalRequired?: (challenge) => Promise<HumanApproval>` (HITL callback). Throws with a clear message when `approval_required` and no callback provided. Deferred: Context Injection (#395), Async Job (#396).

### Fixed

- **`executeLoop` halts on permanent failures + executeWithRetry added** (#424) — Two Level 2 gaps addressed: (1) `runtime.execute()` now wrapped by `executeWithRetry` with 3-attempt exponential backoff (500ms/1s/2s) for transient failures; (2) `else` branch now halts immediately when `execResult.retryable === false` (blocking evals, scope rejections) instead of logging a hint and continuing. Adds 2 contract tests: blocking schema eval halts the loop and returns a non-empty error string.

### Changed

- **Model routing wired into `callLLM`** (#402) — `executeLoop` now resolves `config.modelRouting["standard-analysis"].model` and passes it to every `callLLM()` call. Previously the loop omitted the `model` parameter. Adds a throw guard when `standard-analysis` is absent. `qaAssuranceConfig` dev defaults replaced `"configured-by-operator"` placeholder strings with real Anthropic model IDs.
- **Injectable `callLLM` option on `runQAAssuranceTask`** (#402) — `options.callLLM?: (opts: LLMCallOptions) => Promise<string>` allows tests to capture the resolved model without real API calls.

### Tests
- `tests/mcp-client.test.ts` — verifies `callQAServerTool` export, config wiring (URL, transport), all tools declare `mcpServer: "qa-server"`, and error propagation when qa-server is unreachable. Layer 2 tests added: `runQAAssuranceTask` export, no-API-key throw, callLLM path via invalid key (auth error), SDK error class exports, runtime option signature, and HITL throw when `approvalMode: "always"` and no callback. Integration test for live MCP round-trip is skipped when qa-server is not running.
- `tests/agent.test.ts` — 37 contract tests covering manifest validation, progressive discovery, organization-owned model routing, HITL policy, evals, standalone boot, and invalid manifest rejection.
