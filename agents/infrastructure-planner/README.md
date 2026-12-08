# Infrastructure Planner

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

The Infrastructure Planner prepares source-bound capacity, geographic coverage, quoted cost and requirement alternatives for a qualified planning owner. It compares explicitly available capacity with supplied peak demand and preserves missing evidence, source dates and conflicts.

It runs as a **Stand-alone Agent with Progressive Disclosure (Skills)** using native ADK, installed model/context/evaluation/review components and the independent [Infrastructure MCP](../../servers/infrastructure/README.md). The agent proposes literal cited observations; a separate enrolled human reviews the exact result before private recording.

Private packet recording grants no final route or layout, construction or field execution, procurement or capital approval, ROW or commercial commitment, permit/safety/legal certification, publication, shared-memory promotion or professional authority. Those decisions remain with the qualified human owner.

## Run and test

```sh
cd agents/infrastructure-planner
uv sync --locked
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/infrastructure.json --code-revision COMMIT_SHA
agents-cli info
```

Tests use synthetic data and offline provider responses. The backend native/protected journey also runs from `servers/infrastructure` after its build.

## Configure

| Variable | Purpose |
| --- | --- |
| `INFRASTRUCTURE_MCP_URL` | Compatible MCP endpoint; default `http://127.0.0.1:3012/mcp`, authenticated HTTPS remotely |
| `INFRASTRUCTURE_MCP_ACCESS_TOKEN_FILE` | Private operator-issued backend credential file |
| `INFRASTRUCTURE_MCP_TIMEOUT_SECONDS`, `INFRASTRUCTURE_MCP_REQUEST_TIMEOUT_SECONDS` | Installed client total and request budgets |
| `INFRASTRUCTURE_PLANNER_MODEL_CONFIG_FILE` | Private versioned provider/model/owner/limit configuration |
| `INFRASTRUCTURE_PLANNER_EVENT_CONFIG_FILE` | Private scoped event sink configuration |

For complete approved-packet qualification, configure request timeout 30 seconds and total timeout 45 seconds, above the installed verifier's 15-second budget. Native fixtures have a separate 60-second child deadline. Transport timeout grants no authority or automatic replay of a dispatched operation. Model credentials resolve separately from backend credentials; discovery grants neither model dispatch nor source access.

Read [inputs](docs/INPUTS.md), [behavior](docs/HOW_IT_WORKS.md), [architecture](docs/ARCHITECTURE.md), [integration](docs/INTEGRATION.md), [evaluation](docs/EVALUATIONS.md), [development](docs/DEVELOPMENT.md), [hosting](docs/DEPLOYMENT.md) and [testing](docs/LOCAL_TESTING.md).
