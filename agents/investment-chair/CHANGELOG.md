# Changelog — @shaleyeah/investment-chair

## [Unreleased]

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
