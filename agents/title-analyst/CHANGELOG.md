# Changelog — Title Analyst ADK Agent

## [Unreleased]

- #1180: ten questions, answer cases and rules for what the Title Analyst says, and a table of its responsibilities with their cases. The results before and after are in [how it is evaluated](docs/EVALUATIONS.md#rehearse-it-with-a-model).
  - Breaking for prompts of your own: `draft_title_packet` and `prepare_title_review` take `observations`, and no `packet`. Title names the packet after its tract. An observation holds one quote, and no list of quotes. For a second quote, repeat the statement. The revision of an instrument is optional, and `questionId` fits as well as `question_id`. A small model never got the nested packet through.
  - The service marks an answer that calls a title good, a lease valid, a published table wrong, or something filed (`app/answer-rules.json`).
  - The skills `ownership-review` 1.1.0, `instrument-chain-review` 1.1.0 and `title-review-preparation` 1.2.0 follow the new results of Title. The meaning of an exception stands in the result, and no longer in a reference.
  - A guessed name of a question or an instrument leads to `read_title_inputs`, and no longer to the operator.
  - The description of each tool says for which questions it is.
  - Three new rules in the instruction: if a tool has the answer, call it now and never ask first. It stands near the end, because at the beginning the model answered without a look at the data. Whether a chain of title is complete is unknown, so say neither yes nor no. And the employee writes a packet itself.

- #1197: the tools use the shared `RoleTools`. A waiting review says with its state that nobody in the conversation can decide. After an interrupted submission, a second one points to the first instead of looking as if nothing was submitted.
  - A field that Title does not know is refused. Before, it was dropped without a word.
  - Add a container image that starts the service.

- #1120: the documents name the skills, memory, policies and plain-language answers where they described the older workflow.

- #1083: remove the unused `lint` extra. `docs/TRIAL.md` is the checklist for the first real use.

- #892: with `TITLE_ANALYST_POLICY_SAVES=enabled`, a packet that the owner's policy approved is recorded without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #891: propose a lesson when the title reviewer gives the same correction on two tasks. It counts only after approval.

- #890: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #889: remember approved packets across tasks of an asset, with example settings. It is off until it is set up. Behavior is unchanged without it.

- #888: the procedures are three skills, loaded when a question needs one. The instruction is less than half as long, and people get answers in plain language. Two evaluation cases with a public ownership record are new; the 28 others keep their outcome.

- #1000: use MCP servers that the owner attaches, through `TITLE_ANALYST_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #887: `python -m app.service` serves the Title Analyst to chat clients and applications, with example settings. It gets the task's sources before the first answer. `httpx` is no longer installed with the employee.

- #886: run on any qualified model of seven families, with keys from the credential resolver (`TITLE_ANALYST_CREDENTIAL_CONFIG_FILE`, `TITLE_MCP_ACCESS_TOKEN_REF`). The model writes statements and quoted words only: Title finds every quote and computes its position and hash. For a review Title's own draft is submitted; copying it as JSON is gone. Delete `title_analyst_backend_status`, which returned a fixed text, and the tool that looked up a quote.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #685: Bind exact examination/instrument/policy sources to cited ownership and
  exception packets. Reuse installed native models, private context, review
  supervision and qualification; freeze provisional Fraction/citation/scope and
  authority controls. Add generic/external/source/archive/wheel CI checks.
  Delete source-less guessing/shim exports, global wrappers/default models and
  obsolete shape-only eval paths. Private recording grants no title clearance
  or professional acceptance.

- #722: Use the installed modern MCP client with a private credential-file reference, bounded calls and validated structured results; remove copied session initialization/serialization and correct the `/mcp` endpoint. Role reasoning and later employee qualification remain separately owned.


### Added

- **Architecture audit backfill** — documented the Stand-alone Agent with Progressive Disclosure (Skills) architecture mode, non-selected architecture boundaries, HITL deferral expectations, and added eval/test coverage that prevents misclassification.

- **Title Analyst ADK migration** (#528) — added package-local ADK/Python project shape with `agents-cli-manifest.yaml`, `.agents-cli-spec.md`, `pyproject.toml`, `app/agent.py`, and `app/title_mcp.py`.

- **Title MCP tool parity** (#528) — added ADK Python wrappers for `examine_ownership`, `analyze_lease`, `check_burdens`, and `trace_chain_of_title`.

- **ADK eval coverage** (#528) — added package-local eval dataset/config coverage for control, edge, capability-boundary, and tool-selection cases.

- **Python regression tests** (#528) — added pytest coverage for ADK project shape, Title MCP wrapper parity, eval harness shape, and the absence of dangling npm/TypeScript agent surfaces.

### Changed

- **Agent runtime surface** (#528) — Title Analyst is now an ADK/Python agent package. New Title Analyst reasoning/runtime work belongs in `app/agent.py` and `app/title_mcp.py`.

- **Documentation** (#528) — updated README and docs to use ADK/Python commands for the agent while preserving TypeScript/pnpm only for the `servers/title` MCP backend.

### Removed

- **TypeScript agent adapter** (#528) — removed `package.json`, `tsconfig.json`, `biome.json`, `src/`, and TypeScript-only agent tests from `agents/title-analyst`.
