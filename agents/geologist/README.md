# Geologist ADK Agent

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

**Marcus Aurelius Geologicus** — the ShaleYeah fleet's geological analyst.

Tier 2 ADK/Python intelligence layer over the [`servers/geowiz`](../../servers/geowiz) Tier 1 MCP server. Accepts natural-language geological goals, reasons over Geowiz's tools via MCP/HTTP, and returns synthesized answers.

## What It Does

Geologist turns geological diligence requests into the right Geowiz MCP tool call, sends structured inputs to the backend, and explains the returned well-log observations, formation review or data-quality result. It measures LAS well logs, describes maps, tables, databases, feeds, other logs and seismic files without interpreting them, and says plainly when a request needs a format it cannot read.

It exists so the fleet has one specialist for subsurface evidence and geological context while keeping persistence actions, such as saving a finding, behind explicit confirmation.

## Project Boundary

This package is the Geologist ADK project inside the monorepo. ADK files live here (`agents-cli-manifest.yaml`, `.agents-cli-spec.md`, `pyproject.toml`, `app/agent.py`) and must not be added at repo root.

At runtime:

- ADK owns the agent shape, instructions, eval path, and backend-selection contract.
- Architecture mode is **Stand-alone Agent with Progressive Disclosure (Skills)**.
- The agent executes Geowiz MCP tools through package-local Python wrappers. Review preparation/status are available; `save_finding` needs a backend-issued exact-revision human grant and retains an additional ADK confirmation UI.
- `servers/geowiz` is the independently runnable MCP backend.
- Procedures are [skills](docs/HOW_IT_WORKS.md#skills) in `app/skills/`: LAS quality review, formation analysis, dataset review and review preparation. The Geologist reads one only when a task needs it.
- New Geologist reasoning/runtime work should target `app/agent.py`, `app/skills/` and `app/geowiz_mcp.py`.

For retained work, embed the [scoped working-context runtime](docs/WORKING_CONTEXT.md).
It uses native ADK/SQLite with separate evidence, private work, checkpoints and
reviewed handoffs. Current source rights and byte/token budgets are checked before
model use. The development CLI's in-memory session remains a separate entrypoint.
Use the [human review adapter](../../servers/geowiz/docs/HUMAN_REVIEW.md) to
inspect actual source inputs, request changes/reject/approve and resume a bounded
private finding save after restart.

---

## Run A Geological Task

**ADK path — MCP-backed tools**

Geowiz requires configured MCP access credentials and scopes. Follow its
[private access setup](../../servers/geowiz/docs/HTTP_ACCESS.md), then use the
same credential file in the employee. The installed
[Python MCP client](../../sdk/python/README.md) handles the connection.
Model credentials are separate; the default local policy permits only
`assess_quality` and does not authorize saves.

```bash
cd agents/geologist
uv sync --frozen --extra eval
GEOLOGIST_MODEL_CONFIG_FILE=/absolute/private/models.json \
GEOWIZ_MCP_URL=http://127.0.0.1:3001/mcp \
  GEOWIZ_MCP_ACCESS_TOKEN_FILE="$HOME/.config/shaleyeah/geowiz/credential" agents-cli run \
  "Use assess_geowiz_quality on tests/sample-files/sample.las as LAS data"
```

Complete [model provider setup](../../docs/model-providers.md) before this live command;
you can use a vendor API, your own cloud account, or a local or internal server.
Start Geowiz with the same profile file;
follow the [ordered setup](../../docs/deployment-support.md#run-the-current-reference-locally).
The fixture path resolves on the Geowiz host. This path uses `app/agent.py` and
the role adapter in `app/geowiz_mcp.py` and its installed MCP client; it remains subject to provider,
source and composition qualification.

Start Geowiz separately through its [configured local HTTP launcher](../../servers/geowiz/docs/HTTP_ACCESS.md).

---

## Talk to the Geologist

Run the Geologist as a service and reach it from any chat client that supports MCP protocol
`2026-07-28`, from your own application, or from a terminal:

```bash
GEOLOGIST_SERVICE_CONFIG_FILE=/absolute/private/service.json \
GEOLOGIST_MODEL_CONFIG_FILE=/absolute/private/models.json \
GEOWIZ_MCP_ACCESS_TOKEN_FILE=/absolute/private/mcp-token \
uv run --locked python -m app.service
```

It remembers the conversation about a task, shows its progress, and lists review requests. It
cannot approve or save anything from a chat. Follow
[talk to an employee](../../sdk/employee/docs/SERVICE.md), and start from the
[example settings](examples/service.json) and [task list](examples/tasks.json).

### Give the Geologist more tools

You can attach MCP servers that you already run, for example one that finds offset wells, and
use their tools next to Geowiz's. Write the private file described in
[attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set
`GEOLOGIST_TOOLS_CONFIG_FILE` to it when you start the service. Adding or removing a server
later needs no restart.

Attached tools can only read. The Geologist names the server as the origin of what it returns,
never treats it as reviewed evidence, and never uses it to fill a missing LAS value, unit or
depth. Geowiz stays the only source of LAS evidence and the only way to save a finding.

### Let the Geologist remember approved findings

By default, each task starts fresh. With a memory, the Geologist can use findings that your
reviewer approved in earlier tasks on the same asset. It names the task and review they came
from. Your reviewer chooses each one, and can make the Geologist forget it.

Follow [let an employee remember approved work](../../sdk/employee/docs/MEMORY.md), and set
`GEOLOGIST_MEMORY_CONFIG_FILE` when you start the service.

### Teach the Geologist from your corrections

If you ask for the same change on two tasks, you can turn it into a lesson that the Geologist
follows from then on. You approve each one. Follow
[let an employee learn from corrections](../../sdk/employee/docs/LEARNING.md).

### Let routine findings through

By default, a person approves every finding. You can write a policy that approves routine ones,
with limits, a stop switch and a list to look at later. Follow
[let a policy approve routine findings](../../servers/geowiz/docs/AUTONOMY.md).

### See how the Geologist does over time

[Scorecards](../../evaluations/docs/scorecards.md) show how often your reviewer approves its work,
how much rework it needs, and whether that changes with a new model or skill.

## I want to connect this to Claude Desktop

This connects Geowiz's tools, not the Geologist. Your chat client's own model then uses them.


Add the server (Tier 1) to your MCP config. The Geologist ADK agent consumes that MCP backend through `GEOWIZ_MCP_URL`.

```json
{
  "mcpServers": {
    "geowiz": {
      "command": "pnpm",
      "args": ["--filter", "@shaleyeah/server-geowiz", "start"],
      "cwd": "/path/to/ShaleYeah"
    }
  }
}
```

Load Geowiz's provider credential through your local secret loader, outside the
saved config. Leave `PORT` unset for this stdio launch mode. The configuration
does not establish MCP client/session, identity or professional-result
qualification; see [deployment limits](docs/DEPLOYMENT.md).

---

## Tools

These are the exact tool names the model sees. Each one calls one Geowiz MCP tool.

| Tool | What it does | Type | HITL |
|------|-------------|------|------|
| `geowiz_backend_status` | Report which Geowiz backend this employee is configured to use | query | No |
| `plan_geowiz_tool_call` | Pick the Geowiz tool for a file type; types without a reader come back `unsupported_capability` | query | No |
| `analyze_geowiz_formation` | Approved LAS observations, explicit density assumptions and missing geological evidence | query | No |
| `process_geowiz_well_logs` | Per-curve LAS observations (units, coverage, statistics), paged | query | No |
| `assess_geowiz_quality` | Observed LAS completeness; accuracy stays unknown without reference data | query | No |
| `review_geowiz_dataset` | Describe an approved map, table, database, feed, DLIS or WITSML log, or SEG-Y file: layers, fields, units, gaps and coverage | query | No |
| `prepare_geowiz_review` | Prepare an immutable evidence/assumptions/eval/action packet | command | Returns pending review; cannot approve |
| `get_geowiz_review_status` | Read the authenticated employee's durable review checkpoint | query | No decision authority |
| `save_geowiz_finding` | Execute the exact reviewed private finding save in Geowiz SQLite | **command** | **Yes**, authenticated human grant plus ADK confirmation |

**Supported input.** The Geologist measures LAS 1.2 and 2.0 well logs. It describes, and never
interprets, GeoJSON, shapefiles, GeoPackage, KML, Excel, Access, text tables, RSS or Atom feeds,
DLIS and WITSML logs, and SEG-Y seismic. Documents and ARIES have no reviewed reader, and it says so
(`unsupported_capability`) instead of guessing. See
[formats and public data](../../servers/geowiz/docs/FORMATS.md) for where to find public files.

## HITL Boundary

The agent may read authorized evidence, calculate, draft and request review.
The enrolled human inspects the exact packet and approves, rejects or requests
changes through a separate operator interface. Geowiz checks the bound grant
even for direct MCP calls. Changed inputs/assumptions, revoked rights and expired
grants require fresh review. Saving does not certify geology or promote shared
knowledge. The primary Stand-alone + Skills brain uses a deterministic business
review adapter; it adds no hierarchy or autonomous commitment authority.

---

## Environment variables

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `GEOLOGIST_MODEL_CONFIG_FILE` | For live models | None | Private model profile. Version 0.2.0 files also need a passed [model qualification](../../docs/model-providers.md#prove-the-model-before-you-use-it) |
| `GEOLOGIST_SERVICE_CONFIG_FILE` | For the service | None | Private [service settings](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine) |
| `GEOLOGIST_TOOLS_CONFIG_FILE` | No | None | Private [list of attached MCP servers](../../sdk/employee/docs/TOOLS.md), used by the service |
| `GEOLOGIST_MEMORY_CONFIG_FILE` | No | None | Private [memory settings](../../sdk/employee/docs/MEMORY.md), used by the service |
| `GEOLOGIST_POLICY_SAVES` | No | Off | `enabled` lets the Geologist save a finding that the owner's [policy](../../servers/geowiz/docs/AUTONOMY.md) approved, without a pause in the chat |
| `GEOLOGIST_CREDENTIAL_CONFIG_FILE` | No | None | Private credential resolver settings for Vault, keychain or cloud identity; [setup](../../docs/credentials.md) |
| `GEOLOGIST_EVENT_CONFIG_FILE` | No | None | Private correlated-event configuration and JSONL sink |
| `GEOWIZ_MCP_URL` | No | `http://127.0.0.1:3001/mcp` | Validated Geowiz-compatible MCP endpoint |
| `GEOWIZ_MCP_ACCESS_TOKEN_FILE` | For HTTP tools | None | Owned private file with the launcher's dedicated MCP credential |
| `GEOWIZ_MCP_ACCESS_TOKEN_REF` | No | None | Credential reference used instead of the token file; needs the resolver settings |
| `GEOWIZ_MCP_TIMEOUT_SECONDS` | No | `30` | Total call deadline, at most 120 seconds |
| `GEOWIZ_MCP_REQUEST_TIMEOUT_SECONDS` | No | `10` | HTTP request deadline, at most 120 seconds |
| `GEOWIZ_MCP_PREFLIGHT_ATTEMPTS` | No | `2` | 1–3 setup attempts; tool actions are never automatically replayed |

---

## Build, Test, And Use

Run these from `agents/geologist`.

| Task | Command |
|------|---------|
| Install dependencies | `uv sync --frozen --extra eval` |
| Test project shape and MCP result boundaries | `uv run --frozen pytest -q` |
| Syntax check | `uv run --frozen python -m py_compile app/agent.py app/geowiz_mcp.py` |
| Inspect ADK project | `agents-cli info` |
| Maintainability gate (from the repository root) | `pnpm maintainability`: function size/complexity against [`maintainability-baseline.json`](maintainability-baseline.json) and new copy-paste; see the [gate](../../docs/ci.md#maintainability-gate) |
| Run a live local task | Follow [the ordered setup](../../docs/deployment-support.md#run-the-current-reference-locally) with backend and provider configured |
| Grade source/policy fixtures | `uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/fixture-results.json` |
| Qualify against frozen baseline | See the [reference qualification command](docs/LOCAL_TESTING.md#reference-qualification) for policy, baseline and tested SHA |
| Extract and verify independently | Follow [reference package/container proof](../../docs/reference-packages.md) for clean source builds, installed interfaces and required image receipts |
| Validate the legacy tool profile | `uv run --locked python -m shaleyeah_evaluations tests/eval/eval_config.json --role geologist --dataset geologist.reference=tests/eval/datasets/geologist-adk-reference.json` |

Pytest includes project/eval shape, role mapping/failure and credential controls.
Shared discovery/schema/result, retry/cancel and error checks live in the
[client package](../../sdk/python/README.md). CI also checks installed wheels and
the actual protected Geowiz connection. The [LAS review baseline](../../servers/geowiz/docs/LAS_REVIEW.md)
has pinned public/parser controls; it is not a field accuracy score. Optional
`density_assumptions_json` and `review_confidence_json` forward explicit scenarios
and reviewer assessments with their basis. Live evals need the tool/model and selected grader prerequisites; see
[LOCAL_TESTING.md](docs/LOCAL_TESTING.md#run-adk-evals) for inputs, artifacts and
limits. A passing mock, import or healthy port does not qualify geological work
or backend approval enforcement.

---

## Key files

| Path | Purpose |
|------|---------|
| [`app/agent.py`](app/agent.py) | Package-local ADK entrypoint and Geowiz backend-selection tools |
| [`app/geowiz_mcp.py`](app/geowiz_mcp.py) | Role configuration and ADK execution mappings using the installed MCP client |
| [`app/working_context.py`](app/working_context.py) | Scoped durable catalog, source dependencies, bounded assembly and export/deletion |
| [`app/context_runtime.py`](app/context_runtime.py) | The Geologist on the shared employee runtime |
| [`app/service.py`](app/service.py) | Starts the Geologist as a service for chat clients and applications |
| [`agents-cli-manifest.yaml`](agents-cli-manifest.yaml) | agents-cli project marker for this package only |
| [`.agents-cli-spec.md`](.agents-cli-spec.md) | ADK reference-pair spec and boundaries |
| [`tests/test_adk_project_shape.py`](tests/test_adk_project_shape.py) | Regression tests for package-local ADK shape |
| [`tests/test_adk_mcp_execution_shape.py`](tests/test_adk_mcp_execution_shape.py) | Regression tests for ADK-owned Geowiz MCP execution |
| [`tests/test_adk_eval_harness_shape.py`](tests/test_adk_eval_harness_shape.py) | Regression tests for eval dataset/config coverage |
| [`tests/test_mcp_result_contract.py`](tests/test_mcp_result_contract.py) | Role mapping and failure passthrough controls without a model key |

---

## Documentation

| Doc | Who it's for |
|-----|-------------|
| [HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md) | New to the project — plain-language + five-component framework |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Understanding the topology, execution paths, Arcade patterns |
| [INTEGRATION.md](docs/INTEGRATION.md) | Calling this agent from your own code |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Local setup, state/review requirements and qualified deployment limits |
| [LOCAL_TESTING.md](docs/LOCAL_TESTING.md) | Running both processes locally, HITL testing |
| [WORKING_CONTEXT.md](docs/WORKING_CONTEXT.md) | Retaining and resuming scoped private work, configuration and recovery |
| [DEVELOPMENT.md](docs/DEVELOPMENT.md) | TDD workflow, adding tools, implementation notes |

## Follow a task's events

Optional `GEOLOGIST_EVENT_CONFIG_FILE` enables native agent/model callbacks and
correlated MCP events. Host hooks record validated task/context/work, evaluation
and verified-review references with exact hashes. Raw source bodies, prompts,
arguments and credentials are excluded from this event stream.
[Employee events](../../docs/employee-events.md) provides private configuration,
a complete offline reference trace and recovery limits. The retained runtime
also records selection manifests and context blocks. Review authentication and
protected continuation remain host responsibilities; the existing save
confirmation is a pause, not professional/backend approval.
