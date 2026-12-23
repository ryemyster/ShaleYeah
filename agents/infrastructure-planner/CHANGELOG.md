# Changelog — @shaleyeah/infrastructure-planner

## [Unreleased]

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
