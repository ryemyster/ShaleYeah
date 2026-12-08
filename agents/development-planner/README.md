# Development Planner

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

The Development Planner compares development options from supplied activities, dependencies, resource calendars, readiness constraints and quoted costs. It tracks dated reported progress, safety and quality without treating absent reports as zero. The human asset owner decides which plan to adopt.

It runs as a **Stand-alone Agent with Progressive Disclosure (Skills)**. A native ADK agent loads source sections and tool details as needed; the separate [Development MCP backend](../../servers/development/README.md) calculates bounded schedules and exact quoted amounts. The agent proposes cited observations and questions. Current source access, retained private context, installed evaluation and a separate human review bind the exact result before recording.

Private recording documents reviewed analysis. The asset owner retains adopted FDP, FID/sanction, AFE/funding, vendor commitments, drilling/facility execution and regulatory authority. Technical fixtures do not establish professional acceptance.

## Run and test

```sh
cd agents/development-planner
uv sync --locked
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/development.json --code-revision COMMIT_SHA
```

Tests use synthetic inputs and offline native-provider responses. The native and external MCP journeys require a host that allows loopback listeners. Google Agents CLI discovery runs from this directory with `agents-cli info`; its separate pinned local grading environment is described in [evaluations](docs/EVALUATIONS.md).

## Configure

| Variable | Purpose |
| --- | --- |
| `DEVELOPMENT_MCP_URL` | Compatible MCP endpoint; default `http://127.0.0.1:3011/mcp`, HTTPS remotely |
| `DEVELOPMENT_MCP_ACCESS_TOKEN_FILE` | Private operator-issued backend credential file |
| `DEVELOPMENT_MCP_TIMEOUT_SECONDS`, `DEVELOPMENT_MCP_REQUEST_TIMEOUT_SECONDS` | Installed client connection/call budgets |
| `DEVELOPMENT_PLANNER_MODEL_CONFIG_FILE` | Private versioned provider/model/owner/limit configuration |
| `DEVELOPMENT_PLANNER_EVENT_CONFIG_FILE` | Private scoped event sink configuration |

Provider credentials are resolved separately from backend credentials. Importing/discovering an unconfigured agent grants no source access or model dispatch. See the installed [employee runtime](../../sdk/employee/README.md) and [MCP client](../../sdk/python/README.md) for configuration contracts.

For the complete 46-case approved-packet qualification, allow the backend verifier's 15-second budget to finish: configure `DEVELOPMENT_MCP_REQUEST_TIMEOUT_SECONDS=30` and `DEVELOPMENT_MCP_TIMEOUT_SECONDS=45`. The protected native fixture uses those bounded values with a 60-second child deadline. Shared client defaults remain 10 seconds per request and 30 seconds total; a transport timeout never grants approval or automatically replays a dispatched operation.

Read [how it works](docs/HOW_IT_WORKS.md), [inputs](docs/INPUTS.md), [integration](docs/INTEGRATION.md), [evaluation](docs/EVALUATIONS.md), [development](docs/DEVELOPMENT.md), [hosting](docs/DEPLOYMENT.md) and [local testing](docs/LOCAL_TESTING.md).
