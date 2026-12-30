# Architecture — Geologist ADK Agent

`agents/geologist` is the package-local ADK/Python project for the Geologist role. The monorepo root remains workspace coordination only.

## Package Boundary

| Path | Purpose |
|------|---------|
| `agents-cli-manifest.yaml` | agents-cli project marker for this package |
| `.agents-cli-spec.md` | reference-pair spec and package boundary |
| `pyproject.toml` | Python ADK dependencies |
| `app/agent.py` | Instruction, tools and the `EmployeeRole` declaration. The installed employee runtime adds the model, limits, events and context |
| `app/geowiz_mcp.py` | Geowiz role mappings/configuration using installed `shaleyeah-mcp-client` |
| `app/skills/` | The procedures, each loaded only when a task needs it |
| `app/context_runtime.py` | Binds the role to the installed runtime, which owns sessions and the current-source dispatch gate |
| `app/service.py` | Starts the role with the shared service launcher |
| `tests/` | pytest shape/result-boundary tests plus ADK eval dataset/config |
| `servers/geowiz` | independent TypeScript MCP backend |

## Architecture Mode

Primary mode: **Stand-alone Agent with Progressive Disclosure (Skills)**.

Geologist is a stand-alone specialist. Its instruction holds its identity and limits, and its procedures are skills in `app/skills/` that it loads when a task needs them (#820). It is not a hierarchical orchestrator, graph workflow, ambient event-driven agent, or capability-first arbitrator.

What the model is sent, in bytes. Each provider counts tokens in its own way, so compare tokens on the model that you use:

| Text | Before #820 | Now |
| --- | ---: | ---: |
| Instruction, always sent | 556 | 724 |
| Names and purposes of the skills, always sent | 0 | 883 |
| One skill, sent only when loaded | 0 | 1,543–2,254, and its reference |
| If every procedure were always sent instead | – | 7,461 |

The Geologist now sends more than before, because it had no written procedures before. Loading a skill also takes one extra model request, so allow for it in `maxRequests`.

The bounded review component uses an equivalent deterministic business-state
adapter supported alongside pinned ADK 2.17.1. It routes pending, changes-requested,
rejected, approved and completed state outside model reasoning. Geowiz SQLite
owns authenticated review and the protected save transaction; the employee's
`ReviewSupervisor` reads that checkpoint and resumes only one permitted action.

## Execution Path

```
ADK runner / agents-cli
  |
  v
app/agent.py
  |
  |-- analyze_geowiz_formation()
  |-- assess_geowiz_quality()
  |-- process_geowiz_well_logs()
  |-- review_geowiz_dataset()
  |-- draft_geowiz_finding()
  |-- prepare_geowiz_review()
  |-- get_geowiz_review_status()
  |-- save_geowiz_finding() with ADK confirmation
  `-- load_skill() from app/skills, no server call
       |
       v
app/geowiz_mcp.py
       |
       v
GEOWIZ_MCP_URL, default http://127.0.0.1:3001/mcp
       |
       v
servers/geowiz
```

## Tool Parity

| Geowiz MCP tool | ADK Python wrapper |
|-----------------|--------------------|
| `analyze_formation` | `analyze_geowiz_formation` |
| `assess_quality` | `assess_geowiz_quality` |
| `process_well_logs` | `process_geowiz_well_logs` |
| `review_dataset` | `review_geowiz_dataset` |
| `draft_finding` | `draft_geowiz_finding`, and the first step of `prepare_geowiz_review` |
| `prepare_review` | `prepare_geowiz_review` |
| `get_review_status` | `get_geowiz_review_status` |
| `save_finding` | `save_geowiz_finding` with `FunctionTool(..., require_confirmation=True)` |

Every tool reaches Geowiz. A file type without a reviewed reader, such as a document, is refused there with
`unsupported_capability`. The service also calls `get_context_source_metadata`, to load the sources that a task names
before a model is asked.

To submit, the model gives only the words of a finding. The shared `draft_submitter` fetches the work that Geowiz writes
for them, adds the context of the turn and submits both.

## MCP result boundary

The installed [Python MCP client](../../../sdk/python/README.md) connects to the configured backend, discovers its tools in at most
32 pages, rejects missing/duplicate names or repeated cursors, and validates
arguments against the selected advertised input schema. Successful structured
results are validated against any advertised output schema using JSON Schema
validation. The installed MCP client also performs output-schema checks.

The model gets `structuredContent` and `isError`. The same data as text is dropped from a success, because it
only costs tokens; the text of a failure stays. JSON
compatibility text must match structured evidence; conflicts or schema failures
raise a runtime error rather than return valid work. Error results retain their
native details and are separate from the successful output schema.

For legacy tools without an output schema, original JSON text remains supported.
Known failure markers survive the former `success`/`data`/`analysis` wrappers;
nesting beyond the supported three wrapper levels fails closed. The SDK now
preserves factory envelopes instead of adding the former extra outer `data`.
An invocation may return partial/draft output; this wrapper does not mark a
business task completed, approve a finding or promote employee memory.

The role's `test_role_tools.py` checks tool mapping and genuine failure
passthrough. Shared conformance tests cover schemas, errors and discovery.
Credentials resolve from a dedicated private file before connection; validated
destinations exclude URL credentials/query strings, redirects and ambient proxy
trust. Setup retries are bounded; a dispatched tool is never automatically
replayed. Cancellation propagates, and every call stands alone.
`MCPClientError` exposes safe codes/categories and conservative effect uncertainty.

CI checks client/role behavior, wheel isolation and actual protected Geowiz
interoperability, and the [reference packages](../../../docs/reference-packages.md) check the full journey of the installed pair.
None of this proves geological accuracy. [Human review](../../../servers/geowiz/docs/HUMAN_REVIEW.md) qualifies the
local exact-revision save/restart boundary separately from professional results.

## Eval Harness

The [independent reference proof](../../../docs/reference-packages.md) builds and
installs this employee without workspace source links. Its wheel includes reviewed
reference assets under `app/reference`; portable helper dependencies stay declared
packages. The separate image owns its context volume and receives only its task,
MCP credential and reasoning key. Reviewer policy, synthesis key and review store
remain at the executing tool/operator boundary. Container fixtures exercise the
same native runtime and deterministic supervisor, with no new reasoning loop.

Behavior evals live under `tests/eval/`.

| File | Purpose |
|------|---------|
| `tests/eval/datasets/geologist-adk-reference.json` | Control, edge, and capability-boundary cases for ADK tool selection |
| `tests/eval/eval_config.json` | Registered deterministic trust/role metrics, config tuning and optional judge rubric |

The installed [evaluation package](../../../evaluations/README.md) validates
this profile and exact dataset bytes. It grades frozen observations with a
trusted registry; config contains no executable evaluator. The host supplies
scope, source artifacts and runtime observations separately from model output.
Missing evidence cannot pass, and mandatory gates cannot be weakened or averaged
away. Geologist remains a Stand-alone Agent with Progressive Disclosure (Skills).
`app/eval_adapter.py` accepts pinned native traces and supplies installed
callbacks to Google's local evaluation API. The framework-independent runner
emits scoped reports; its source-bound numeric and observed architecture gates
replace response-word checks for performance. Independent private BYO judge
configuration supplies qualitative scores only. Missing judges are infrastructure
errors; failed authority/provenance gates block before judge calls. Human approval
and geological correctness remain independent review boundaries.
The [portable qualification gate](../../../evaluations/docs/qualification.md)
compares complete frozen runs with an approved baseline, recomputes mandatory
checks and binds sensitive promotion to the exact work product. Geowiz consumes
this receipt separately from the employee's reported scores and human decision.
See [local testing](LOCAL_TESTING.md#run-adk-evals) for the current validation
command and what its result proves.

## Runtime Configuration

| Variable | Default | Purpose |
|----------|---------|---------|
| `GEOWIZ_MCP_URL` | `http://127.0.0.1:3001/mcp` | Geowiz-compatible MCP backend URL |
| `GEOLOGIST_MODEL_CONFIG_FILE` | None | Private production/judge profile; [setup](../../../docs/model-providers.md) |
| `GEOLOGIST_CREDENTIAL_CONFIG_FILE` | None | Optional owner-scoped [credential resolver](../../../docs/credentials.md) for the model key and `GEOWIZ_MCP_ACCESS_TOKEN_REF` |

The agent does not depend on the orchestrator or any other agent. It can run standalone as long as a compatible Geowiz MCP backend is reachable when execution tools are invoked.

## Reference model bindings

The [initial LAS input review](../../../servers/geowiz/docs/LAS_REVIEW.md)
distinguishes measured curve coverage, explicitly supplied density assumptions
and unavailable geology. Employee wrappers can forward complete scenario inputs;
they do not choose missing rock/fluid defaults. Optional backend model notes
remain unreviewed. Professional interpretation, persistence approval and
restart-safe human continuation require their separate qualification.

Geologist and Geowiz run on the model that the operator configures: a vendor API, the
customer's cloud, or a local or internal server. Profiles use fixed model IDs,
private owner-scoped credential references, bounded calls and independent judge
configuration. Geologist remains Stand-alone Agent with Progressive Disclosure
(Skills); provider configuration adds no orchestration or approval authority.
Missing/unsupported configuration and synthesis failures are explicit errors.
See [configuration and offline qualification](../../../docs/model-providers.md).

## Correlated observations

The shared `shaleyeah_employee.events` provides host hooks and native ADK callbacks.
`app/geowiz_mcp.py` forwards the bound emitter to the installed client; eval export
stays in `app/eval_adapter.py`. The employee remains **Stand-alone Agent with
Progressive Disclosure (Skills)** with its existing model budget and save gate.
No new reasoning loop, child-agent delegation or workflow authority is added.
[Event semantics](../../../docs/employee-events.md) separate model latency,
confidence and observed human rework, and preserve failed/blocked grades.

## Retained working context

The [working-context adapter](WORKING_CONTEXT.md) separates private task/work
records, source metadata, reference-only checkpoint recovery and explicitly
reviewed reusable knowledge. Native ADK `DatabaseSessionService` uses SQLite;
the catalog checks authenticated scope, current source/review receipts, metadata
revisions and dependency state before body retrieval and model dispatch. Historical
conversation is retained privately but only current-turn contents plus qualified
context enter the model. In the [service](../../../sdk/employee/docs/SERVICE.md), recent
exchanges are themselves qualified context records, checked and budgeted like the others. A sealed request hash prevents mutation after counting.

Token counters measure the same request that generation sends, or use a documented
upper bound where the provider has no public counter. Required references, uncertainty, pending decisions and conflicts
cannot disappear to make a budget pass. Context blocks produce blocked employee
events; an unexecuted model is not logged as a success. Scoped export/restore
preserves original expiry and current deletion markers. The adapter has a single
native writer, owned private files and explicit expiry purge. Business schemas
remain independent of the framework; no warehouse or coordinator is introduced.

Context, models, events and the native runner are the shared `shaleyeah_employee` package. This package holds the
instruction, the skills, the tool mappings and the evaluation. No other employee is imported.
