# Changelog — @shaleyeah/infrastructure-planner

## [Unreleased]

- #1185: ten questions with what each answer needs, 12 answer cases, and `app/answer-rules.json` with what the Infrastructure Planner may never claim: a clear route, a granted permit, reserved capacity, a connected pipeline, or a cost of the whole project. The service checks every answer against them. `docs/EVALUATIONS.md` has the measured results, before and after, with every failure.

- #1227: `docs/EVALUATIONS.md` lists each responsibility with its cases or the reason why there is none, and the measured time and size.

- #1125: the documents name the skills, memory, policies and plain-language answers.

- #1088: remove `infrastructure_planner_backend_status`, which returned a fixed text, the tools that looked up a quote and read source metadata, the unused `lint` extra and `httpx`, and test helpers and tests of code that is gone. `docs/TRIAL.md` is the checklist for the first real use.

- #942: with `INFRASTRUCTURE_PLANNER_POLICY_SAVES=enabled`, a packet that the owner's policy approved is recorded without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #941: propose a lesson when the planning owner gives the same correction on two tasks. It counts only after approval.

- #940: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #939: remember approved packets across tasks of an asset, with example settings. It is off until it is set up.

- #938: the procedures are three skills, loaded when a question needs one, and people get answers in plain language. JSON only if the request asks for it. An evaluation case with a public record is new; the 41 others keep their outcome.

- #1005: use MCP servers that the owner attaches, through `INFRASTRUCTURE_PLANNER_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #937: `python -m app.service` serves the Infrastructure Planner to chat clients and applications, with example settings and a container image. It gets the task's sources before the first answer.

- #936: run on any qualified model of seven families, with keys from the credential resolver (`INFRASTRUCTURE_PLANNER_CREDENTIAL_CONFIG_FILE`, `INFRASTRUCTURE_MCP_ACCESS_TOKEN_REF`). The model writes a summary and quoted words only: Infrastructure finds every quote and computes its position and hash. For a review Infrastructure's own draft is submitted; copying it as JSON is gone.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

### #689

- Add source-bound native Infrastructure work with exact capacity/unit, declared map coverage, quoted costs and source requirement reconciliation.
- Reuse installed provider/context/evaluation/source/review components, current rights and separate enrolled exact private review.
- Replace source-free heuristics, the second model runtime, generic dispatch and inline shape-only evaluation; build clean independent artifacts.
- Add provisional frozen 41-case qualification, actual returned native output and source/wheel/archive verification. Technical fixtures grant no professional authority.
- #722: Use the installed modern MCP client with a private credential-file reference, bounded calls and validated structured results; remove copied session initialization/serialization and correct the `/mcp` endpoint. Role reasoning and later employee qualification remain separately owned.

### Changed

- **Infrastructure Planner ADK migration and adapter retirement** (#543) — Converted this package into a package-local ADK/Python project, added Python MCP wrappers and eval/pytest coverage for all current Infrastructure tools, documented the Stand-alone + Skills architecture mode and infrastructure HITL deferral boundary, and removed the legacy TypeScript agent surface. `servers/infrastructure` remains the TypeScript/pnpm MCP backend.

### Fixed

- **`executeLoop` halts on permanent failures + executeWithRetry + injectable callLLM** (#427) — Added `executeWithRetry` with 3-attempt exponential backoff, permanent halt guard (`!execResult.retryable`), model routing via `reasoningModel`, and `callLLM?` injectable option. Matching the geologist Level 2 reference. 2 new contract tests.

### Added

- **Step B: Tier 2 agent implementation** (#375) — Full infrastructure-planner agent replacing the stub:
  - `src/agent/infrastructure-client.ts` — MCP HTTP client with Timeout Boundary, Recovery Guide, and Error Classification Arcade patterns
  - `src/agent/index.ts` — `infrastructurePlannerManifest` (4 tools), `infrastructurePlannerConfig` (port 3012), `createInfrastructurePlannerRuntime()`, `createInfrastructurePlannerEndpoint()`, `runInfrastructurePlannerTask()` (Layer 2 LLM execution loop)
  - `tests/mcp-client.test.ts` — 12 tests for Layer 1 client and Layer 2 runTask loop
  - `tests/agent.test.ts` — 31 contract tests: manifest/config validation, progressive discovery, model routing, HITL, evals, health endpoint, scope enforcement, blocking eval halt, invalid manifest rejection

## [0.1.0] — 2026-06-04

### Added

- Initial package stub created during monorepo conversion (#385)
