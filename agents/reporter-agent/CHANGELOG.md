# Changelog — Reporter employee

## [Unreleased]

- #1188: ten questions with what each answer needs, 19 answer cases, and `app/answer-rules.json` with what the Reporter may never claim: that sources agree, that a report was published or sent, advice to invest, a certain value, or a disclaimer that it left out. "Nothing is submitted" says that this is about the employee's own report. A refused draft says that the model can correct it itself, and asks nobody. `docs/EVALUATIONS.md` has a table of every responsibility with its cases, and the results before and after.

- #1128: the documents name the skills, memory, policies and plain-language answers. `docs/EVALUATIONS.md` explains the nine cases.

- #1091: remove `reporter_backend_status`, which returned a fixed text, `synthesize_report`, which asked a second model for a note, and test helpers of code that is gone. `docs/TRIAL.md` is the checklist for the first real use. The Python package is called `shaleyeah-reporter-agent-adk`, like its folder, and the ADK agent `reporter_agent`.

- #972: with `REPORTER_POLICY_SAVES=enabled`, a report that the owner's policy approved is kept without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #971: propose a lesson when the report owner gives the same correction on two tasks. It counts only after approval.

- #970: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #969: remember approved reports across tasks of an asset, with example settings. It is off until it is set up.

- #968: the procedures are three skills, loaded when a question needs one, and people get answers in plain language. JSON only if the request asks for it. Evaluation cases with shared work and with an unknown value are new; the six others keep their outcome.

- #1008: use MCP servers that the owner attaches, through `REPORTER_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #967: `python -m app.service` serves the Reporter to chat clients and applications, with example settings and a container image. It gets the task's sources before the first answer.

- #966: **breaking for operators and other callers.** Run on any qualified model of seven families, with keys from the credential resolver (`REPORTER_CREDENTIAL_CONFIG_FILE`, `REPORTER_MCP_ACCESS_TOKEN_REF`). The model writes a summary and names the findings that come first: the server writes every value. For a review the server's own draft is submitted; copying it as JSON is gone.

- #1116: document `REPORTER_EVENT_CONFIG_FILE`.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #722: pin the shared MCP 2026-07-28 profile and maintained client dependencies; preserve existing role/source/review behavior and migrate direct protocol fixtures and standalone checks.

### Changed

- #541: native ADK/Python Reporter uses installable employee context/provider/MCP/review helpers, explicit BYO profiles and independently configurable role evaluations. Its own source-backed context survives restart; exact human review and current source rights govern private publication.
- #541: clean source, wheel and npm exports with locked dependencies, external compatible MCP peer, separate container recipes and required CI controls. Initial judgments are research fixtures; live/domain quality and final human acceptance remain separate.

### Removed

- #541: displaced TypeScript loop, private MCP client, npm/config surfaces and their tests from #441. Native ADK and the shared protocol client now own those paths.
