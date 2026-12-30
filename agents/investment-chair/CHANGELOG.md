# Changelog — @shaleyeah/investment-chair

## [Unreleased]

- #1189: ten questions with what each answer needs, 21 answer cases, and `app/answer-rules.json` with what the Investment Chair may never claim: a recommendation, a value of the asset, an offer, committed capital, that all specialists agree, or that it is the investment owner itself. The skills name who approved a work, the limit that binds and the shares in percent. For a "what if" with another price it says whether that price is above the bid ceiling, and names no way around the limit. A submission needs no draft before it. No skill holds an example number any more: 3/7 stood there for a fraction, and was given as the concentration before any tool was asked. `docs/EVALUATIONS.md` has a table of every responsibility with its cases, and the results before and after.

- #1129: the documents name the skills, memory, policies and plain-language answers.

- #1092: remove `investment_chair_backend_status`, which returned a fixed text, the tools that looked up a quote and read source metadata, the unused `lint` extra and `httpx`, and test helpers and tests of code that is gone. `docs/TRIAL.md` is the checklist for the first real use.

- #982: with `INVESTMENT_CHAIR_POLICY_SAVES=enabled`, a packet that the owner's policy approved is recorded without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #981: propose a lesson when the investment owner gives the same correction on two tasks. It counts only after approval.

- #980: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #979: remember approved packets across tasks of an asset, with example settings. It is off until it is set up.

- #978: the procedures are three skills, loaded when a question needs one, and people get answers in plain language. JSON only if the request asks for it. An evaluation case with a public record is new; the 43 others keep their outcome.

- #1009: use MCP servers that the owner attaches, through `INVESTMENT_CHAIR_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #977: `python -m app.service` serves the Investment Chair to chat clients and applications, with example settings and a container image. It gets the task's sources before the first answer.

- #976: run on any qualified model of seven families, with keys from the credential resolver (`INVESTMENT_CHAIR_CREDENTIAL_CONFIG_FILE`, `DECISION_MCP_ACCESS_TOKEN_REF`). The model writes a summary and quoted words only: Decision finds every quote and computes its position and hash. For a review Decision's own draft is submitted; copying it as JSON is gone.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #690: Native configured employee with current source hooks, durable private context, actual-output qualification, original specialist review/limits/dissent and separate exact human review/resume. Preserve all three business purposes through named Decision tools. Delete the generic dispatcher, keyword planner, old inline YAML/reference and shape-only MCP/eval tests. Keep initial R1 bytes and record R2 metadata/provenance-control timing honestly.
- #722: Use the installed modern MCP client with a private credential-file reference, bounded calls and validated structured results; remove copied session initialization/serialization and correct the `/mcp` endpoint. Role reasoning and later employee qualification remain separately owned.

### Changed

- **Investment Chair ADK migration and adapter retirement** (#539) — Converted this package into a package-local ADK/Python project, added Python MCP wrappers and eval/pytest coverage for all current Decision tools, documented the Stand-alone + Skills architecture mode and investment governance HITL deferral boundary, and removed the legacy TypeScript agent surface. `servers/decision` remains the TypeScript/pnpm MCP backend.

### Added

- `runInvestmentChairTask` Layer 2 execution loop — LLM-driven multi-step loop with Permission Gate via `runtime.execute()`, HITL throw when no callback provided, and max-steps synthesis (#439)
- `executeWithRetry` — exponential backoff (500ms/1s/2s, up to 3 retries) for retryable tool failures before surfacing error to LLM (#439)
- **Permanent halt guard** — `executeLoop` returns immediately when `execResult.retryable === false` (blocking evals, scope rejections, security gates); does not continue to next LLM step (#439)
- 3 decision tools: `investment-chair.make_investment_decision`, `investment-chair.calculate_bid_strategy`, `investment-chair.analyze_portfolio_fit` — all wired to `@shaleyeah/server-decision` over HTTP (port 3013) (#439)
- `callDecisionTool` MCP HTTP client — delegates to `@shaleyeah/server-decision` over HTTP transport (#439)
- `createInvestmentChairRuntime` / `createInvestmentChairEndpoint` factories (#439)
- `investmentChairManifest` + `investmentChairConfig` — full Arcade-compliant manifest with HITL, evals (schema: blocking, redactSecrets: blocking), memory namespace, and model routing (#439)
- 55 tests: full contract suite (manifest validation, progressive discovery, model routing, HITL policy, evals, health endpoint, permanent halt) + MCP client tests (#439)
