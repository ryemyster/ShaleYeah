# Changelog — Drilling Engineer ADK Agent

## [Unreleased]

- #1183: ten questions with what each answer needs, 14 answer cases, and `app/answer-rules.json` with what the Drilling Engineer may never claim: a safe operation, a low risk for an unknown hazard, or a cost of the well. The service checks every answer against them. `docs/EVALUATIONS.md` has the measured results, before and after, with every failure.

- #1227: `docs/EVALUATIONS.md` lists each responsibility with its cases or the reason why there is none, and the measured time and size.

- #1123: the documents name the skills, memory, policies and plain-language answers.

- #1086: remove `drilling_engineer_backend_status`, which returned a fixed text, the tools that looked up a quote and read source metadata, the unused `lint` extra and `httpx`, and tests of code that is gone. `docs/TRIAL.md` is the checklist for the first real use.

- #922: with `DRILLING_ENGINEER_POLICY_SAVES=enabled`, a packet that the owner's policy approved is recorded without a pause in the chat. Off by default. An evaluation case shows that the employee cannot widen its own policy.

- #921: propose a lesson when the drilling engineer gives the same correction on two tasks. It counts only after approval.

- #920: scorecards of real decisions, with an example policy. There is no baseline before the first 20 decisions.

- #919: remember approved packets across tasks of an asset, with example settings. It is off until it is set up.

- #918: the procedures are three skills, loaded when a question needs one, and people get answers in plain language. JSON only if the request asks for it. An evaluation case with a public record is new; the 33 others keep their outcome.

- #1003: use MCP servers that the owner attaches, through `DRILLING_ENGINEER_TOOLS_CONFIG_FILE`. The employee is unchanged when nothing is attached.

- #917: `python -m app.service` serves the Drilling Engineer to chat clients and applications, with example settings and a container image. It gets the task's sources before the first answer.

- #916: run on any qualified model of seven families, with keys from the credential resolver (`DRILLING_ENGINEER_CREDENTIAL_CONFIG_FILE`, `DRILLING_MCP_ACCESS_TOKEN_REF`). The model writes a summary, statements and quoted words only: Drilling finds every quote and computes its position and hash. For a review Drilling's own draft is submitted; copying it as JSON is gone.

- #1061: update to ADK 2.17.1 and to libraries without known vulnerabilities. No behavior changes.

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #686: implement the standalone native employee with typed current source/task tools, installed configured models/events/private retained context and exact engineer review supervision. Add 33 frozen provisional research-backed controls, independent job/actual-output grading and source/wheel/native/external-client qualification. Delete generic wrappers/default model and obsolete inline/shape-only eval assets. Private recording grants no operational, well-control, safety or capital authority.
- #722: Use the installed modern MCP client with a private credential-file reference, bounded calls and validated structured results; remove copied session initialization/serialization and correct the `/mcp` endpoint. Role reasoning and later employee qualification remain separately owned.

### Added

- **Drilling Engineer ADK migration** (#532) — added package-local ADK/Python project shape with `agents-cli-manifest.yaml`, `.agents-cli-spec.md`, `pyproject.toml`, `app/agent.py`, and `app/drilling_mcp.py`.
- **Drilling MCP tool parity** (#532) — added ADK Python wrappers for `design_drilling_program`, `estimate_well_costs`, and `assess_drilling_risks`.
- **Architecture classification** (#532) — documented and tested Drilling Engineer as a Stand-alone Agent with Progressive Disclosure (Skills), not a hierarchical, graph-based, ambient, or capability-first agent for this slice.
- **HITL boundary coverage** (#532) — documented and tested deferral for final drilling programs, AFE approval, spud approval, field-execution authorization, and safety-critical approval.
- **ADK eval coverage** (#532) — added package-local eval dataset/config coverage for control, edge, capability-boundary, architecture-boundary, and tool-selection cases.
- **Python regression tests** (#532) — added pytest coverage for ADK project shape, Drilling MCP wrapper parity, eval harness shape, architecture classification, HITL boundary markers, and the absence of dangling npm/TypeScript agent surfaces.

### Changed

- **Agent runtime surface** (#532) — Drilling Engineer is now an ADK/Python agent package. New Drilling Engineer reasoning/runtime work belongs in `app/agent.py` and `app/drilling_mcp.py`.
- **Documentation** (#532) — updated README and docs to use ADK/Python commands for the agent while preserving TypeScript/pnpm only for the `servers/drilling` MCP backend.

### Removed

- **TypeScript agent adapter** (#532) — removed `package.json`, `tsconfig.json`, `biome.json`, `src/`, and TypeScript-only agent tests from `agents/drilling-engineer`.

## [0.1.0] — 2026-06-10

### Added

- Historical TypeScript Tier 2 implementation paired with `servers/drilling`. This package surface is retired by the #532 ADK migration; new Drilling Engineer agent work belongs in `app/`.
