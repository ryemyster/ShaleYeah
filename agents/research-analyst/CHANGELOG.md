# Changelog — Research Analyst

## [Unreleased]

- #1186: ten questions with what each answer needs, 17 answer cases, and `app/answer-rules.json` with what the Research Analyst may never claim: that sources agree, an average or a choice between two reports, a search of its own, and advice. `docs/EVALUATIONS.md` has a table of every responsibility with its cases, and the results before and after.

- #1126: the documents name the skills, memory, policies and plain-language answers. The labels and their sources are described in `docs/EVALUATIONS.md`.

- #1089: remove `research_analyst_backend_status`, which returned a fixed text, the tools that looked up a quote and read source metadata, the unused `lint` extra and `httpx`, and test helpers and tests of code that is gone. `check_research_coverage` replaces `conduct_market_research` and `analyze_competition`, which returned what `read_research_inputs` already had. `docs/TRIAL.md` is the checklist for the first real use.

- #952: with `RESEARCH_ANALYST_POLICY_SAVES=enabled`, a packet that the owner's policy approved is recorded without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #951: propose a lesson when the research owner gives the same correction on two tasks. It counts only after approval.

- #950: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #949: remember approved packets across tasks of an asset, with example settings. It is off until it is set up.

- #948: the procedures are three skills, loaded when a question needs one, and people get answers in plain language. JSON only if the request asks for it. An evaluation case with a published document is new; the 29 others keep their outcome.

- #1006: use MCP servers that the owner attaches, through `RESEARCH_ANALYST_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #947: `python -m app.service` serves the Research Analyst to chat clients and applications, with example settings and a container image. It gets the task's sources before the first answer.

- #946: run on any qualified model of seven families, with keys from the credential resolver (`RESEARCH_ANALYST_CREDENTIAL_CONFIG_FILE`, `RESEARCH_MCP_ACCESS_TOKEN_REF`). The model writes a summary, quoted words and, if someone asks, its own reading: Research finds every quote and computes its position and hash. For a review Research's own draft is submitted; copying it as JSON is gone.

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
