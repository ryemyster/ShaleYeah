# Changelog — Development Planner

## [Unreleased]

- #1184: ten questions with what each answer needs, 14 answer cases, and `app/answer-rules.json` with what the Development Planner may never claim: a best schedule, a cost of the whole project, or an adopted plan. The service checks every answer against them. `docs/EVALUATIONS.md` has the measured results, before and after, with every failure.

- #1227: give the dates as Development returns them. `docs/EVALUATIONS.md` lists each responsibility with its cases or the reason why there is none, and the measured time and size.

- #1124: the documents name the skills, memory, policies and plain-language answers.

- #1087: remove `development_planner_backend_status`, which returned a fixed text, the tools that looked up a quote and read source metadata, the unused `lint` extra and `httpx`, and tests of code that is gone. `docs/TRIAL.md` is the checklist for the first real use.

- #932: with `DEVELOPMENT_PLANNER_POLICY_SAVES=enabled`, a packet that the owner's policy approved is recorded without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #931: propose a lesson when the asset owner gives the same correction on two tasks. It counts only after approval.

- #930: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #929: remember approved packets across tasks of an asset, with example settings. It is off until it is set up.

- #928: the procedures are three skills, loaded when a question needs one, and people get answers in plain language. JSON only if the request asks for it. An evaluation case with a public record is new; the 46 others keep their outcome.

- #1004: use MCP servers that the owner attaches, through `DEVELOPMENT_PLANNER_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #927: `python -m app.service` serves the Development Planner to chat clients and applications, with example settings and a container image. It gets the task's sources before the first answer.

- #926: run on any qualified model of seven families, with keys from the credential resolver (`DEVELOPMENT_PLANNER_CREDENTIAL_CONFIG_FILE`, `DEVELOPMENT_MCP_ACCESS_TOKEN_REF`). The model writes a summary, statements and quoted words only: Development finds every quote and computes its position and hash. For a review Development's own draft is submitted; copying it as JSON is gone.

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
