# Changelog — Risk Analyst ADK Agent

## [Unreleased]

- #1179: ten questions, answer cases and rules for what the Risk Analyst says, and a table of its responsibilities with their cases. The results before and after are in [how it is evaluated](docs/EVALUATIONS.md#rehearse-it-with-a-model).
  - The service also marks an answer that calls an earthquake likely, or advises for or against drilling (`app/answer-rules.json`).
  - The skills `loss-scenario-review` 1.1.0, `risk-register-review` 1.1.0 and `risk-review-preparation` 1.1.1 follow the new results of Risk Analysis.
  - `calculate_risk` is gone. `compare_risk_scenarios` needs no names, and without them it calculates every declared model.
  - Two new rules in the instruction: if a tool has the answer, call it now and never ask first. And for a "what if", say that the operator has to declare it first.

- #1192: `app/answer-rules.json` says what the Risk Analyst may never claim, and `tests/eval/questions.json` has the questions of a rehearsal.

- #1197: the tools use the shared `RoleTools`. A waiting review says with its state that nobody in the conversation can decide. After an interrupted submission, a second one points to the first instead of looking as if nothing was submitted.

- #1119: the documents name the skills, past events, policies and memory where they described the older workflow.

- #1082: remove the unused `lint` extra. `docs/TRIAL.md` is the checklist for the first real use.

- #882: with `RISK_ANALYST_POLICY_SAVES=enabled`, an appraisal that the owner's policy approved is recorded without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #881: propose a lesson when the risk owner gives the same correction on two tasks. It counts only after approval.

- #880: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #879: remember approved appraisals across tasks of an asset, with example settings. It is off until it is set up. Behavior is unchanged without it.

- #878: the procedures are three skills, loaded when a question needs one. The instruction is half as long, and people get answers in plain language. Two evaluation cases with past events are new; the 18 others keep their outcome.

- #999: use MCP servers that the owner attaches, through `RISK_ANALYST_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #877: `python -m app.service` serves the Risk Analyst to chat clients and applications, with example settings. It gets the task's sources before the first answer. The container starts it too; before, it printed a text and stopped. `httpx` is no longer installed with the employee.

- #876: run on any qualified model of seven families, with keys from the credential resolver (`RISK_ANALYST_CREDENTIAL_CONFIG_FILE`, `RISK_ANALYSIS_MCP_ACCESS_TOKEN_REF`). The model names the work to submit, and the backend's own draft goes to the reviewer; copying it as JSON is gone. A scenario model is named by its ID alone. Delete `risk_analyst_backend_status`, which returned a fixed text.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.
- #682: Adopt installed context/provider/client/review helpers and a native source-bound joint-scenario employee. Grade actual returned work with six mandatory Risk floors and 18 frozen control/edge/authority cases; retain exact pending review across restart and require qualified enrolled human approval before private recording. Remove the latest-model alias, displaced project-data/sampling wrappers and shape-only evals. Add isolated package/container controls and required Risk CI registration; professional calibration and human MVP acceptance remain separate.
- #722: Use the installed modern MCP client with a private credential-file reference, bounded calls and validated structured results; remove copied session initialization/serialization and correct the `/mcp` endpoint. Role reasoning and later employee qualification remain separately owned.


### Added

- **Architecture audit backfill** — documented the Stand-alone Agent with Progressive Disclosure (Skills) architecture mode, non-selected architecture boundaries, HITL deferral expectations, and added eval/test coverage that prevents misclassification.
- **Risk Analyst ADK migration** (#527) — added package-local ADK/Python project shape with `agents-cli-manifest.yaml`, `.agents-cli-spec.md`, `pyproject.toml`, `app/agent.py`, and `app/risk_analysis_mcp.py`.
- **Risk Analysis MCP tool parity** (#527) — added ADK Python wrappers for `assess_investment_risk` and `monte_carlo_simulation`.
- **ADK eval coverage** (#527) — added package-local eval dataset/config coverage for control, edge, capability-boundary, and tool-selection cases.
- **Python regression tests** (#527) — added pytest coverage for ADK project shape, Risk Analysis MCP wrapper parity, eval harness shape, and the absence of dangling npm/TypeScript agent surfaces.

### Changed

- **Agent runtime surface** (#527) — Risk Analyst is now an ADK/Python agent package. New Risk Analyst reasoning/runtime work belongs in `app/agent.py` and `app/risk_analysis_mcp.py`.
- **Documentation** (#527) — updated README and docs to use ADK/Python commands for the agent while preserving TypeScript/pnpm only for the `servers/risk-analysis` MCP backend.

### Removed

- **TypeScript agent adapter** (#527) — removed `package.json`, `tsconfig.json`, `biome.json`, `src/`, and TypeScript-only agent tests from `agents/risk-analyst`.
