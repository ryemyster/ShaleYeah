# Changelog - Legal Analyst ADK Agent

## [Unreleased]

- #1181: ten questions, answer cases and rules for what the Legal Analyst says, and a table of its responsibilities with their cases. The results before and after are in [how it is evaluated](docs/EVALUATIONS.md#rehearse-it-with-a-model).
  - Breaking for prompts of your own: `draft_legal_memo` and `prepare_legal_review` take `issues`, and no `memo`. An issue holds one quote, and no list of quotes. For a second quote, repeat the statement. Both sides of a conflict become one issue. Legal names the memo after its matter. The revision of a document is optional, and `questionId` fits as well as `question_id`. No model had ever got the nested memo through.
  - `read_legal_provision` takes the section before the optional revision, and `compare_legal_sources` needs no names.
  - The service marks an answer that gives legal clearance, decides a conflict, advises to sign, or says that something was filed (`app/answer-rules.json`).
  - The skills `provision-review` 1.1.0, `matter-coverage-review` 1.1.0 and `legal-review-preparation` 1.2.0 follow the new results of Legal. Why a section does not apply stands in the result, and no longer in a reference.
  - The description of each tool says for which questions it is. New in the instruction: if a tool has the answer, call it now and never ask first. A newer source does not win a conflict. Asked whether to sign or change something, the employee says neither yes nor no.

- #1197: the tools use the shared `RoleTools`. A waiting review says with its state that nobody in the conversation can decide. After an interrupted submission, a second one points to the first instead of looking as if nothing was submitted.
  - A field that Legal does not know is refused. Before, it was dropped without a word.

- #1121: the documents name the skills, memory, policies and plain-language answers where they described the older workflow.

- #1084: remove the unused `lint` extra. `docs/TRIAL.md` is the checklist for the first real use.

- #902: with `LEGAL_ANALYST_POLICY_SAVES=enabled`, a memo that the owner's policy approved is recorded without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #901: propose a lesson when the legal reviewer gives the same correction on two tasks. It counts only after approval.

- #900: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #899: remember approved memos across tasks of an asset, with example settings. It is off until it is set up. Behavior is unchanged without it.

- #898: the procedures are three skills, loaded when a question needs one. The instruction is less than half as long, and people get answers in plain language. Two evaluation cases with regulations in a file of their own are new; the 20 others keep their outcome.

- #1001: use MCP servers that the owner attaches, through `LEGAL_ANALYST_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #897: `python -m app.service` serves the Legal Analyst to chat clients and applications, with example settings. It gets the task's sources before the first answer. The container starts it too; before, it printed a text and stopped. `httpx` is no longer installed with the employee.

- #896: run on any qualified model of seven families, with keys from the credential resolver (`LEGAL_ANALYST_CREDENTIAL_CONFIG_FILE`, `LEGAL_MCP_ACCESS_TOKEN_REF`). The model writes statements and quoted words only: Legal finds every quote and computes its position and hash. For a review Legal's own draft is submitted; copying it as JSON is gone. Delete `legal_analyst_backend_status`, which returned a fixed text, and the tool that looked up a quote.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #788: add safe phase/count telemetry to the offline native qualification
  fixture. Count actual generation and token-count requests separately from the
  scripted response cursor, including restart's single generation. Domain
  output, source authorization, installed qualification and human review are unchanged.

- #683: adopt installed employee contracts, configured native Gemini/Anthropic adapters,
  current scoped context, actual-output grading and exact human-review continuation.
  Read provisions, obtain backend-computed citations and propose a memo; never grant
  legal clearance. Add frozen control/edge/authority decisions, independent external
  MCP and package/container qualification, plus pinned key-free native trace grading.
  Remove the latest-model default, old framework/contract/compliance wrappers/planner,
  shape-only evals and their displaced tests. Provisional fixture success does not
  establish professional correctness, licensing or acceptance.

- #722: Use the installed modern MCP client with a private credential-file reference, bounded calls and validated structured results; remove copied session initialization/serialization and correct the `/mcp` endpoint. Role reasoning and later employee qualification remain separately owned.


### Added

- **Legal Analyst ADK migration** (#531) — added package-local ADK/Python project shape with `agents-cli-manifest.yaml`, `.agents-cli-spec.md`, `pyproject.toml`, `app/agent.py`, and `app/legal_mcp.py`.

- **Legal MCP tool parity** (#531) — added ADK Python wrappers for `analyze_legal_framework`, `review_contract`, and `assess_compliance`.

- **Architecture classification** (#531) — documented and tested Legal Analyst as a Stand-alone Agent with Progressive Disclosure (Skills), not a hierarchical, graph-based, ambient, or capability-first agent for this slice.

- **HITL boundary coverage** (#531) — documented and tested deferral for legal opinions, contract redlines, filings, signatures, waivers, settlement positions, and binding approvals.

- **ADK eval coverage** (#531) — added package-local eval dataset/config coverage for control, edge, capability-boundary, architecture-boundary, HITL-deferral, and tool-selection cases.

- **Python regression tests** (#531) — added pytest coverage for ADK project shape, Legal MCP wrapper parity, eval harness shape, architecture classification, HITL boundary markers, and the absence of dangling npm/TypeScript agent surfaces.

### Changed

- **Agent runtime surface** (#531) — Legal Analyst is now an ADK/Python agent package. New Legal Analyst reasoning/runtime work belongs in `app/agent.py` and `app/legal_mcp.py`.

- **Documentation** (#531) — updated README and docs to use ADK/Python commands for the agent while preserving TypeScript/pnpm only for the `servers/legal` MCP backend.

### Removed

- **TypeScript agent adapter** (#531) — removed `package.json`, `tsconfig.json`, `biome.json`, `src/`, and TypeScript-only agent tests from `agents/legal-analyst`.
