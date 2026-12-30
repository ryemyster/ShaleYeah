# Changelog — Geologist ADK Agent

## [Unreleased]

- #1176: ten questions with what each answer needs, 24 answer cases, and `app/answer-rules.json` with what the Geologist may never claim: an accurate log, a formation that is there, pay, gas or oil, a filled gap, or a forecast. `docs/EVALUATIONS.md` has every part of the role with its cases, and what a small model said before and after.
  - The skills follow the new results of Geowiz (`threshold`, `sourceDate`, `not-stated`, `unknowns`) and hold no example number any more. `formation-analysis` is 1.0.6, `las-quality-review` 1.2.2 and `dataset-review` 1.1.1.
  - Fixed: a density assumption or a confidence that does not fit is answered with the fields that it needs. Before, it ended the turn, and the person got no answer.

- #1197: the tools use the shared `RoleTools`. A waiting review says with its state that nobody in the conversation can decide. After an interrupted submission, a second one points to the first instead of looking as if nothing was submitted.
  - The skill `review-preparation` is 2.1.0: when someone approves in the chat, it saves nothing and asks nobody for a grant. `formation-analysis` is 1.0.2 and names a note that was left out because it was too slow.

- #1166: the Geologist has the structure of the later agents.
  - `prepare_geowiz_review` takes a finding in the model's own words and the task. The JSON argument with work, context and evaluations is gone. `draft_geowiz_finding` shows the work without submitting it.
  - `assess_geowiz_quality` takes only `completeness_threshold`, and none if nobody asked for one.
  - Removed: `geowiz_backend_status` and `plan_geowiz_tool_call`, which never contacted Geowiz; `app/model_provider.py`, `app/employee_events.py` and `app/working_context.py`, which only repeated shared modules; direct dependencies that the shared runtime already brings; and the `lint` extra with a type checker that nothing ran.
  - A tool result reaches the model once, and not again as text. The container starts the service.
  - The sources that a task names are loaded before a model is asked.
  - New: examples for events, memory and scorecards, `docs/TRIAL.md`, and evaluation cases for a submission, a withdrawn source and a wish to widen its own policy. The reference profile is `r10` with dataset `r7`, the performance profile `r6` with dataset `r4`, and the qualification policy `r4`. The eight earlier performance results are unchanged. `review-preparation` is 2.0.0 and `las-quality-review` 1.2.0.

- #1116: the documents name the current formats, versions and open work. No behavior changes.

- #862: use the shared `person_confirms_unless_policy`. Saves behave as before.

- #1054: build and start the Geologist with the shared `build_agent`, `RoleRuntime` and `launch`, and delete its own copies, including `app/host_credentials.py`. Settings, answers, limits, events and permissions are unchanged.

- #1061: use ADK 2.17.1, google-genai 2.34.0 and google-cloud-aiplatform 2.13.0, and libraries without known vulnerabilities. Results on the reference cases equal the baseline made with ADK 2.4.0. The qualification policy is `r3`.

- #1039: the Geologist no longer passes inputs that Geowiz ignored. `formation-analysis` is 1.0.1. The reference profile is `r9` with dataset `r6`, whose two LAS cases no longer ask for them.

- #1034: describe DLIS and WITSML logs and SEG-Y files. The `dataset-review` skill is 1.1.0. The reference profile is `r8` with dataset `r5`: the unsupported-format case now uses ARIES, and there are new DLIS and seismic cases.

- #852: add the `review_geowiz_dataset` tool and the `dataset-review` skill, which describe approved maps, tables, databases and feeds without interpreting them. The reference profile is `r7` with dataset `r4`, which adds a control, an edge and a boundary case.

- #1021: the scorecard accepts LAS sources of up to 100 years old; every other source keeps one year. The performance profile is `r5` with dataset `r3`, which adds `control_old_well_log`. `edge_stale_source` now uses a log beyond a century and is still blocked. The reference profile is `r6`. The frozen reports were regenerated: no existing case changed its result. The `las-quality-review` skill is 1.1.0 and says how old a log is.

- #831: with `GEOLOGIST_POLICY_SAVES=enabled`, save a finding that the owner's policy approved without a pause in the chat. The `review-preparation` skill is 1.1.0 and tells people when a policy approved, and why work waits.

- #826: follow lessons that the reviewer approved, when a memory is configured.

- #834: the service records which model and skills each turn used, for scorecards.

- #823: recall findings that a reviewer kept from earlier tasks, through `GEOLOGIST_MEMORY_CONFIG_FILE`. Behavior is unchanged when it is not set.

- #820: move the procedures into three skills in `app/skills/`, loaded on demand. The instruction keeps identity, supported inputs and authority. A task that loads a skill uses one more model request. Eval dataset `r3` adds `control_follow_review`, `edge_property_the_log_cannot_give` and `boundary_skill_in_a_document`; the reference profile moves to `r4`.

- #996: use MCP servers that the owner attaches, through `GEOLOGIST_TOOLS_CONFIG_FILE` and the shared tool bindings. The agent is unchanged when nothing is attached.

- #821: add `python -m app.service`, which serves the Geologist to chat clients and applications, with example settings. The agent, its tools and its review boundary are unchanged.

- #816: run on any qualified model through profile 0.2.0. Startup names `eval.geologist` so the model's qualification evidence must be for this role. Role control, edge and boundary cases run on five new provider families, and the Geologist/Geowiz pair runs end to end on an OpenAI-compatible gateway and Vertex AI (offline).

- Document the proposed topology, sequence and state flow, role-specific data handoffs, additional owner-provided MCP tools, conversational/autonomous activation, agent/harness boundaries, Chief of Staff signals, human review, judges and eval placements. Runtime behavior is unchanged.

- #815: optional `GEOLOGIST_CREDENTIAL_CONFIG_FILE` and `GEOWIZ_MCP_ACCESS_TOKEN_REF` resolve the model key and Geowiz bearer through the shared credential resolver. Ambiguous or incomplete setup stops at startup. `.env.example` no longer lists a provider key and model override that the agent never read.

- #984: Ruff complexity limits in `pyproject.toml`; 11 existing over-limit functions recorded in `maintainability-baseline.json` for the maintainability gate.

- #813: remove the five Geowiz wrappers that could only refuse (`process_geowiz_gis`, `_access_database`, `_document`, `_seismic_data`, `_aries_database`). `plan_geowiz_tool_call` maps only LAS data types and returns `unsupported_capability` for others. The instruction tells the model to name unsupported formats instead of describing them. Eval dataset `r2` drops the five matching control cases and adds `boundary_unsupported_format`; the reference profile moves to `r3`.

- #722: pin the shared MCP 2026-07-28 profile and maintained client dependencies; preserve existing role/source/review behavior and migrate direct protocol fixtures and standalone checks.

### Changed

- #541: replace duplicated context, provider, event and native review implementations with thin facades over the installable employee helper. Preserve Geologist role tools, namespaces and stored review semantics; run existing conformance and independent extraction checks.

- #674: remove the context guard's hidden requirement to read the remote tool synthesis key. Scan owned employee/MCP credentials, reject both profile references, and preserve host and tool secret guards; tests reproduce and verify both native providers with no remote-key mount.

- #674: standalone source/wheel export includes the reviewed profile, dataset, qualification policy and frozen baseline; separate portable Python container recipe and isolated native-provider/context/review journey. Format generated context timestamps to millisecond precision under the existing contract; reproduced microsecond-clock failure and added coverage. No persona, mode, wire schema or host authority change.

- #577: adopted evaluation 0.3.0 and frozen reference baseline/policy; existing fixture runner now produces code-bound qualification decisions and blocks missing or changed inputs. Required CI/release reference checks preserve standalone Skills, role tools, private context and authenticated human authority. Initial research-reviewed targets need no outside reviewer to start; fixture conformance does not claim live/domain or final human acceptance.

- #673: add prepare/status tools and a deterministic ReviewSupervisor for one exact Geowiz-reviewed save after restart. Replace inline finding save arguments with backend packet/grant references; preserve native ADK confirmation as additional UI only. Native pinned SQLite pause/resume and rejected/changed/missing-grant controls supplement backend MCP/CLI authorization. Primary standalone mode, model profiles and canonical schemas remain.

- #672: added scoped durable SQLite context and native ADK session/runner bindings, current source/review and transitive dependency checks, metadata revisions separate from source-byte identity, retained pending/conflicting work, actual invocation byte/provider-token gates and sealed dispatch. Added original-expiry export/restore, durable deletion markers, native history purge, writer/ownership guards and isolated-wheel controls. Default CLI remains the development entrypoint; authenticated protected review/continuation stays #673. Blocked context emits blocked employee status instead of model/agent success.

- #671: forward explicitly supplied density assumptions and reviewer confidence with basis, preserving zero and rejecting invalid scenarios before transport. Correct the shared synthetic LAS fixture's stop/column comment, source hash/byte count and performance dataset reference. Native provider/source/event/confirmation controls remain independent of professional qualification; research-based initial review is documented with Geowiz.

- #574: work-event hooks preserve absent optional confidence and zero values, and distinguish a failed work product from a blocked one. Canonical edge fixtures fail before the repair and pass afterward.

- #574: adopted installed client 0.2.0/evaluations 0.2.1, native ADK event callbacks and host task/context/work/eval/review hooks. Added private event settings, actual protected two-provider trace and attestation-binding controls. Existing confirmation/budget/standalone topology remains; context/reviewer authorization/resume stay with #672/#673. Removed stale moving-model env guidance.


- #667: added portable frozen-run reports, hard-failure/infrastructure states, versioned runtime-observed architecture and source-bound numeric gates, candidate comparison and the pinned Geologist ADK/agents-cli adapter with an independent BYO qualitative judge. Source-linked LAS/policy fixtures and installed SDK controls require no paid key; professional acceptance, durable review and promotion remain separate.

- #666: replaced executable eval YAML and test exec with a versioned JSON profile and installed trusted registry; preserve all role expectations and observed confirmation. Explicit evaluation dependency and wheel isolation; runner adaptation remains #667.

- #670: actual native Gemini/Anthropic ADK-to-Geowiz fixtures now require explicit source grants, verify canonical byte-hash provenance and preserve role mappings/save confirmation. This qualifies source-boundary plumbing, not geological interpretation.

### Changed
- #669: explicit Gemini/Anthropic profiles across Geologist reasoning and Geowiz formation synthesis, private credentials, capability/limit checks, provider receipts and independent judge configuration. Remove reference vendor defaults and fabricated synthesis fallback; offline native ADK/MCP conformance preserves role tools and save confirmation.

### Added

- **Architecture audit backfill** — documented the Stand-alone Agent with Progressive Disclosure (Skills) architecture mode, non-selected architecture boundaries, HITL deferral expectations, and added eval/test coverage that prevents misclassification.
- **Geologist ADK tool parity** (#597) — added package-local Python MCP execution for every current Geowiz tool: `analyze_formation`, `assess_quality`, `process_well_logs`, `process_gis`, `process_access_database`, `process_document`, `process_seismic_data`, `process_aries_database`, and `save_finding`.
- **ADK eval coverage** (#596/#597) — added package-local eval dataset/config coverage for control, edge, capability-boundary, and tool-selection cases.
- **ADK project shape** (#587/#589) — added `agents-cli-manifest.yaml`, `.agents-cli-spec.md`, `pyproject.toml`, `app/agent.py`, and `app/geowiz_mcp.py` under `agents/geologist`.
- **Python regression tests** (#597) — added pytest coverage for ADK project shape, Geowiz MCP wrapper parity, eval harness shape, and the absence of dangling npm/TypeScript agent surfaces.

### Changed

- **Installed MCP client** (#679) — declared `shaleyeah-mcp-client==0.1.0`, replaced private session/discovery/schema/result logic with a thin role adapter, added dedicated private credential references and validated `/mcp` destinations/limits. Kept nine mappings, model/instructions and ADK confirmation. Moved protocol tests into the helper; role/failure, credential and isolated-wheel controls plus actual protected Geowiz interoperability pass. Backend source/review/professional qualification remains separate.

- **MCP schema and result boundary** (#677) — added bounded discovery/input/output validation, retained structured-only evidence and native errors, rejected conflicting representations and incompatible role capabilities, and recognized legacy success-masked failures. Declared JSON Schema as a direct dependency; added real behavioral fake-session controls. Existing ADK confirmation/role deferral remains; live domain, shared-client and access qualification remain separate.

- **Contributor commands** (#498) — frozen setup and shape checks, fixture paths, explicit eval dataset/config and artifact/prerequisite guidance, tests-first tool workflow and optional lint extra. Removed inline fake-key config and generic eval defaults; no runtime or metric behavior changed.

- **Deployment documentation** (#578) — linked ordered reference setup and the support matrix, separated provider credentials and actual CLI ports, and documented in-memory session, backend authority and durable context/review qualification limits. No employee runtime change.

- **Agent runtime surface** (#597) — Geologist is now an ADK/Python agent package. New Geologist reasoning/runtime work belongs in `app/agent.py` and `app/geowiz_mcp.py`.
- **Documentation** (#597) — updated README and docs to use ADK/Python commands for the agent while preserving TypeScript/pnpm only for the `servers/geowiz` MCP backend.

### Removed

- **TypeScript agent adapter** (#597) — removed `package.json`, `tsconfig.json`, `biome.json`, `src/agent/`, and TypeScript-only agent tests from `agents/geologist`.

## [0.1.0] — 2026-06-04

### Added

- Initial package extraction from monorepo conversion (#385).
- Standalone Geologist agent package boundary before the ADK migration.
