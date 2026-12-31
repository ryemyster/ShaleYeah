# Changelog — @shaleyeah/economist

## [Unreleased]

- #1178: ten questions, answer cases and rules for what the Economist says, and a table of its responsibilities with their cases. The results before and after are in [how it is evaluated](docs/EVALUATIONS.md#rehearse-it-with-a-model).
  - The service marks an answer that advises an investment, promises a profit, judges a price or claims reserves (`app/answer-rules.json`).
  - The skills `scenario-comparison` 1.1.0 and `scenario-basis-review` 1.1.0 follow the new results of Econobot. The reasons for a missing IRR stand in the result now, so the reference `metric-reasons.md` is gone.
  - `compare_scenarios` needs no names any more. Without them it compares every declared scenario.

- #1197: the tools use the shared `RoleTools`. A waiting review says with its state that nobody in the conversation can decide. After an interrupted submission, a second one points to the first instead of looking as if nothing was submitted.
  - The skill `scenario-review-preparation` is 1.2.0: when someone approves in the chat, it saves nothing and asks nobody for a grant. `scenario-basis-review` is 1.0.1 and names the code `source_not_supplied`.

- #1081: remove `economist_backend_status`, which returned fixed text and never contacted the server. The specification and guides say what is true today, and `docs/TRIAL.md` is the checklist for the first real use.

- #872: with `ECONOMIST_POLICY_SAVES=enabled`, record a scenario that the owner's policy approved without a pause in the chat. The `scenario-review-preparation` skill is 1.1.0 and says when a policy decided. The profile is `r5` with a case for an employee that widens its own policy.

- #871: a correction that a reviewer gave on two tasks becomes a proposed lesson, and advice only after the reviewer approves it. It is off until the memory is set up.

- #870: scorecards of real decisions, with an example policy. There is no baseline until 20 real decisions exist.

- #869: remember approved scenarios across tasks of an asset, with example settings. It is off until it is set up. Behavior is unchanged without it.

- #868: the procedures are three skills that load on demand: `scenario-basis-review`, `scenario-comparison` and `scenario-review-preparation`. The instruction is shorter and answers are in plain language, with JSON only if asked. Two evaluation cases cover published prices.

- #998: use MCP servers that the owner attaches, through `ECONOMIST_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #867: `python -m app.service` serves the employee over MCP and HTTP. Its inputs come from Econobot before the first answer. The container starts the service. `httpx` is only needed for tests.

- #866: run on the shared builder and runtime, with any qualified model profile, managed keys and rotation without a restart. `prepare_scenario_review` takes the task, the scenarios and a revision, and submits Econobot's own draft; the JSON argument is gone.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #680: run Google's real local custom-metric handler without its credential-dependent cloud facade. Keep the strict two-provider gate, reject remote metrics, pin the private test-only SDK seam and record input hashes. Actual hosted traces pass without credentials; a changed returned value is rejected.

- #680: pin the agents-cli 1.3.1 grading SDK compatibility set independently from production runtime dependencies. Keep actual native trace grading mandatory when upstream SDK releases change.

- #680: replace the copied TypeScript loop/private client and npm/config/tests with native ADK/Python, own durable source-bound context, editable job scorecard and actual returned-output grading. Reuse installed helpers; add exact separate human scenario review/resume, independent external MCP and source/wheel/archive/container controls. No capital authority or professional certification.

- #722: require dedicated private MCP credentials, normalize the configured route, bound discovery/deadlines/response bytes and deny redirects. Preserve successful content and stop automatic replay after uncertain dispatch or a genuine failed tool response.

- #722: pin the shared MCP 2026-07-28 profile and maintained client dependencies; preserve existing role/source/review behavior and migrate direct protocol fixtures and standalone checks.

### Added
- `runEconomistTask` Layer 2 execution loop — LLM-driven multi-step loop with Permission Gate via `runtime.execute()`, HITL throw when no callback provided, and max-steps synthesis (#364)
- `executeWithRetry` — exponential backoff (500ms/1s/2s, up to 3 retries) for retryable tool failures before surfacing error to LLM (#364)
- CLI entrypoint — `npx tsx src/agent/index.ts "<goal>"` runs a task directly from the shell (#364)
- `callEconobotTool` MCP HTTP client — delegates to `@shaleyeah/server-econobot` over HTTP transport (#364)
- `createEconomistRuntime` / `createEconomistEndpoint` factories (#364)

### Changed
- `modelRouting` dev defaults wired to real Anthropic model IDs (`claude-sonnet-4-6` for standard-analysis, `claude-opus-4-8` for deep-reasoning, `claude-haiku-4-5-20251001` for small-fast / local-private) — replaces `configured-by-operator` placeholders (#364)
- `executeLoop` resolves `reasoningModel` from `config.modelRouting["standard-analysis"]` and passes it to all `callLLM()` calls so BYOE overrides flow through (#364)

### Fixed
- **`executeLoop` halts on permanent failures** (#423) — The `else` branch previously appended a hint string and continued the loop when `execResult.retryable === false` (blocking evals, scope rejections, security gates). Now returns immediately with the error string, matching the geologist Level 2 reference. Adds 2 tests to `tests/agent.test.ts` covering blocking schema eval halt + error string assertion.
