# Changelog — Market Analyst ADK Agent

## [Unreleased]

- #1182: ten questions, answer cases and rules for what the Market Analyst says, and a table of its responsibilities with their cases. The results before and after are in [how it is evaluated](docs/EVALUATIONS.md#rehearse-it-with-a-model).
  - The service marks an answer that forecasts a price, advises to hedge or sell, calls a price fair, or says that something was sold (`app/answer-rules.json`).
  - The skills `price-comparison` 1.1.0, `scenario-review` 1.1.0 and `market-review-preparation` 1.2.0 follow the new results of Market. Why a price does not count stands in the result, and no longer in a reference.
  - The description of each tool says for which questions it is, and the one for saving that a grant exists only after an approval in the review system.
  - New in the instruction: asked whether to hedge, sell or buy, the employee says neither yes nor no.

- #1122: the pages describe the service, skills, memory, lessons, scorecards and policies as they are.

- #1085: `tests/eval/run_fixture_evals.py` decides all cases and makes the qualification evidence; `run_qualification.py` and `fixture_cases.py` are gone, and it needs `--code-revision`. Remove the unused `lint` extra. `docs/TRIAL.md` is the checklist for the first real use.

- #912: with `MARKET_ANALYST_POLICY_SAVES=enabled`, a packet that the owner's policy approved is recorded without a pause in the chat. Off by default. A new evaluation case covers an employee that tries to widen its own policy.

- #911: propose a lesson when the commercial owner gives the same correction on two tasks. It counts only after the owner approves it. It uses the settings of the memory, and is off without them.

- #910: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #909: remember approved packets across tasks of an asset, with example settings. It is off until it is set up. Behavior is unchanged without it.

- #908: the procedures are three skills, loaded when a question needs one. The instruction is less than half as long, and people get answers in plain language. Two evaluation cases with published prices are new; the 21 others keep their outcome.

- #1002: owners can attach their own MCP servers (`MARKET_ANALYST_TOOLS_CONFIG_FILE`). Their tools can only read, and never supply a price, a differential, a heat content or a scenario.

- #907: `python -m app.service` serves the Market Analyst to chat clients and applications, with example settings. It gets the task's sources before the first answer. The container starts it too; before, it printed a text and stopped. `httpx` is no longer installed with the employee.

- #906: run on any qualified model of seven families, with keys from the credential resolver (`MARKET_ANALYST_CREDENTIAL_CONFIG_FILE`, `MARKET_MCP_ACCESS_TOKEN_REF`). The agent, its context and its tools use the shared builder and runtime.
  - The model writes a title, a summary and limitations only. Market takes the series and the scenarios from the mandate. For a review Market's own draft is submitted; copying it as JSON is gone.
  - Removed `market_analyst_backend_status`, which returned a fixed text, and the tool that looked up a source's metadata. The runtime still checks every source.
  - The default address of Market is `http://127.0.0.1:3007/mcp`.

- #905: the employee can use published prices of EIA that its operator supplies. It explains the operator's differential with a regional average, and says when a published heat content converted a price.
  - Breaking: removed the tools `analyze_market_conditions` and `competitive_market_analysis`.
  - The check of a finished packet accepts files of published series next to the three own.

- #904: the check of a finished packet compares the exact source and its evidence, and no longer the time of reading, which the shared runtime sets at every read. The evaluation results are unchanged.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.
- #684: Adopt shared configured native runtime, current source/private context,
  declarative twelve-gate scorecard, actual final-output grading and the common
  review supervisor. Bind exact work/scenarios to installed qualification and a
  separate human decision before private recording. Preserve advisory tools;
  replace global wrappers, old inline eval YAML/data and shape-only tests with
  functional contracts, frozen cases and native/independent-package controls.
  Add extraction/container artifacts and required role CI. Initial labels and
  prices remain provisional fictional fixtures, without professional acceptance.

- #708: Document the repaired backend's unavailable/source/assumption fields and
  host configuration; correct the protected HTTP setup instructions and remove
  the stale fixed-price fallback example from the project spec. Agent code,
  reasoning and full employee qualification remain owned by #684.

- #722: Use the installed modern MCP client with a private credential-file reference, bounded calls and validated structured results; remove copied session initialization/serialization and correct the `/mcp` endpoint. Role reasoning and later employee qualification remain separately owned.


### Added

- **Architecture audit backfill** — documented the Stand-alone Agent with Progressive Disclosure (Skills) architecture mode, non-selected architecture boundaries, HITL deferral expectations, and added eval/test coverage that prevents misclassification.
- **Market Analyst ADK migration** (#530) — added package-local ADK/Python project shape with `agents-cli-manifest.yaml`, `.agents-cli-spec.md`, `pyproject.toml`, `app/agent.py`, and `app/market_mcp.py`.
- **Market MCP tool parity** (#530) — added ADK Python wrappers for `analyze_market_conditions` and `competitive_analysis`.
- **ADK eval coverage** (#530) — added package-local eval dataset/config coverage for control, edge, capability-boundary, and tool-selection cases.
- **Python regression tests** (#530) — added pytest coverage for ADK project shape, Market MCP wrapper parity, eval harness shape, and the absence of dangling npm/TypeScript agent surfaces.

### Changed

- **Agent runtime surface** (#530) — Market Analyst is now an ADK/Python agent package. New Market Analyst reasoning/runtime work belongs in `app/agent.py` and `app/market_mcp.py`.
- **Documentation** (#530) — updated README and docs to use ADK/Python commands for the agent while preserving TypeScript/pnpm only for the `servers/market` MCP backend.

### Removed

- **TypeScript agent adapter** (#530) — removed `package.json`, `tsconfig.json`, `biome.json`, `src/`, and TypeScript-only agent tests from `agents/market-analyst`.
