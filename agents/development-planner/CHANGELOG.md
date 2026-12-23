# Changelog — Development Planner

## [Unreleased]

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #687 regression: independently qualify reordered option membership while retaining supplied scheduling priority and source progress comparison order; preserve the original frozen research labels.

- #687 native review: allow the installed verifier to finish within explicit 30-second request/45-second total budgets, below the existing 60-second child deadline; document operator timeout settings.

- #687: source-bound constrained development alternatives, exact line-rounded quote scope, reported schedule/budget/safety/quality and supported deviations; native configured runtime, durable private owner review, independent 46-case qualification and source/wheel/production-client checks. Delete old heuristic/default/wrapper/inline-fixture paths. No adopted-plan or execution authority.

- #722: Use the installed modern MCP client with a private credential-file reference, bounded calls and validated structured results; remove copied session initialization/serialization and correct the `/mcp` endpoint. Role reasoning and later employee qualification remain separately owned.


### Added

- Converted the Development Planner into a package-local ADK/Python agent for #534.
- Added Python MCP wrappers for `create_development_plan`, `estimate_project_timeline`, and `monitor_development_progress`.
- Added pytest coverage for ADK project shape, MCP wrapper parity, eval harness shape, and the no-dangling-npm agent boundary.
- Added ADK eval fixtures for control, edge, and human-review boundary cases.

### Changed

- Rewrote package docs around the current ADK app: what the agent does, how it works, how to run/test/deploy it, and where human review is required.

### Removed

- Removed the old TypeScript agent package surface: `package.json`, `tsconfig.json`, `biome.json`, `src/`, and TypeScript-only agent tests.
