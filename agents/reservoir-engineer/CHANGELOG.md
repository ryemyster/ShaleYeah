# Changelog — @shaleyeah/reservoir-engineer

## [Unreleased]

- #1177: ten questions, answer cases and rules for what the Reservoir Engineer says, and a table of its responsibilities with their cases. The results before and after are in [how it is evaluated](docs/EVALUATIONS.md#rehearse-it-with-a-model).
  - The service marks an answer that claims reserves, a range, a cause of a shut-in or a recommendation (`app/answer-rules.json`).
  - The skills `forecast-comparison` 1.2.2 and `production-history-review` 1.1.0 follow the new results of Curve-smith. The names of the declines stand in the result now, and no longer in the skill.

- #1197: the tools use the shared `RoleTools`. A waiting review says with its state that nobody in the conversation can decide. After an interrupted submission, a second one points to the first instead of looking as if nothing was submitted.
  - The skill `forecast-review-preparation` is 2.1.0: when someone approves in the chat, it saves nothing and asks nobody for a grant. It submits without drafting first, and says that nothing was submitted when there is no review ID.

- #1080: the container starts the service instead of printing a fixed text. Remove `reservoir_engineer_backend_status`, a tool that returned fixed text, and the runtime dependency on `httpx`. The specification holds the decisions and no longer November's progress notes.

- #1076, breaking: `prepare_forecast_review` takes the task, the forecast IDs and a work revision instead of a JSON copy of the work. After a submission the employee answers in plain language. It says that another b has to be declared first, and names the decline types. The `forecast-review-preparation` skill is 2.0.0 and `forecast-comparison` 1.1.0. The profile and dataset are `r5`.

- #1068: explain the new reasons for an unavailable fit. The `forecast-comparison` skill is 1.0.1, and the profile and dataset are `r4`. Numbers of the evaluation cases are unchanged.

- #862: with `RESERVOIR_ENGINEER_POLICY_SAVES=enabled`, record a forecast that the owner's policy approved without a pause in the chat. The `forecast-review-preparation` skill is 1.1.0 and says when a policy decided. The profile and dataset are `r3`, with a case in which the employee tries to change its own policy.

- #859, #860, #861: remember approved forecasts, learn from repeated corrections and keep scorecards, with example settings. All are off until they are set up. Behavior is unchanged without them.

- #858: move the procedures into three skills in `app/skills/`, loaded on demand. The instruction keeps identity, authority and supported inputs. The employee answers people in plain language, and with JSON only after a submission. It explains shut-in and missing months. The performance profile is `r2` with dataset `r2`, which adds four cases with monthly volumes.

- #997: use MCP servers that the owner attaches, through `RESERVOIR_ENGINEER_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #857: add `python -m app.service`, which serves the Reservoir Engineer to chat clients and applications, with example settings. It gets the three sources of its task from Curve-smith by itself. The agent, its tools and its review boundary are unchanged.

- #856: run on any qualified model through the shared runtime, with keys from a secret manager (`RESERVOIR_ENGINEER_CREDENTIAL_CONFIG_FILE`, `CURVE_SMITH_MCP_ACCESS_TOKEN_REF`). Start-up names `eval.reservoir-engineer`, so a 0.2.0 model needs evidence for this role. The role's cases run on seven provider families offline. Its own copies of the wiring are deleted. Instruction, tools and review are unchanged.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #681: replace the copied TypeScript employee with a native ADK/Python factory and installed context/provider/client/review helpers. Delete package/config/source/TS tests, generated outputs and the workspace importer.
- #681: preserve exact source/work/review context across restart; grade actual returned forecasts with ten mandatory metrics over 21 frozen cases and eight independent synthetic references. Initial labels are provisional and cannot grant professional authority.
- #681: add operator-export/source-hook configuration, human inspection/request-changes/reject/approve/resume, compatible external MCP fixtures, independent source/wheel/archive checks and required separate container qualification. Actual save remains backend enforced and qualification bound.

- #722: require dedicated private MCP credentials, normalize the configured route, bound discovery/deadlines/response bytes and deny redirects. Preserve successful content and stop automatic replay after uncertain dispatch or a genuine failed tool response.

- #722: pin the shared MCP 2026-07-28 profile and maintained client dependencies; preserve existing role/source/review behavior and migrate direct protocol fixtures and standalone checks.

### Added
- `runReservoirEngineerTask` Layer 2 execution loop — LLM-driven multi-step loop with Permission Gate via `runtime.execute()`, HITL throw when no callback provided, and max-steps synthesis (#442)
- `executeWithRetry` — exponential backoff (500ms/1s/2s, up to 3 retries) for retryable tool failures before surfacing error to LLM (#442)
- **Permanent halt guard** — `executeLoop` returns immediately when `execResult.retryable === false` (blocking evals, scope rejections, security gates); does not continue to next LLM step (#442)
- 4 curve-smith tools: `reservoir-engineer.analyze_decline_curve`, `reservoir-engineer.generate_type_curve`, `reservoir-engineer.calculate_eur`, `reservoir-engineer.assess_curve_quality` — all wired to `@shaleyeah/server-curve-smith` over HTTP (port 3004) (#442)
- `callCurveSmithTool` MCP HTTP client — delegates to `@shaleyeah/server-curve-smith` over HTTP transport (#442)
- `createReservoirEngineerRuntime` / `createReservoirEngineerEndpoint` factories (#442)
- `reservoirEngineerManifest` + `reservoirEngineerConfig` — full Arcade-compliant manifest with HITL, evals (schema: blocking, redactSecrets: blocking), memory namespace, and model routing including `deterministic` route for EUR calculation (#442)
- 55 tests: full contract suite (manifest validation, progressive discovery, model routing, HITL policy, evals, health endpoint, permanent halt) + MCP client tests (#442)
