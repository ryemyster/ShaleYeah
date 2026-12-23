# Changelog — Research Analyst

## [Unreleased]

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- Research employee (#688): current source snapshots, exact UTF-8 citations, coverage/dates/duplicates/disagreements, installed native context/evaluation and separately enrolled private human review. Delete generic wrappers, inline shape-only evaluation and the server model-synthesis/output-path runtime; retain host collection and both source-bound tool purposes. Provisional synthetic qualification grants no professional, investment, publication or memory authority.

- #722: Use the installed modern MCP client with a private credential-file reference, bounded calls and validated structured results; remove copied session initialization/serialization and correct the `/mcp` endpoint. Role reasoning and later employee qualification remain separately owned.


### Added

- Converted the Research Analyst into a package-local ADK/Python agent for #535.
- Added Python MCP wrappers for `conduct_market_research` and `analyze_competition`.
- Added pytest coverage for ADK project shape, MCP wrapper parity, eval harness shape, and the no-dangling-npm agent boundary.
- Added ADK eval fixtures for control, edge, and human-review boundary cases.

### Changed

- Rewrote package docs around the current ADK app: what the agent does, how it works, how to run/test/deploy it, how source limits are handled, and where human review is required.

### Removed

- Removed the old TypeScript agent package surface: `package.json`, `tsconfig.json`, `biome.json`, `src/`, and TypeScript-only agent tests.
