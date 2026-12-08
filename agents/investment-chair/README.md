# Investment Chair

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

The Investment Chair helps an investment owner assemble diligence into an advisory packet. It preserves the original specialist work and review limits, compares supplied numbers with the operator's mandate, reconciles price and cost limits, and shows declared portfolio exposure before and after an opportunity.

It runs as a **Stand-alone Agent with Progressive Disclosure (Skills)** using native ADK and the installed model, context, evaluation and review components. The independent [Decision MCP](../../servers/decision/README.md) supplies bounded calculations and source checks. A separately enrolled human inspects the exact work before private recording.

Private packet recording authorizes retaining the exact advisory material for its enrolled owner. Investment or capital approval, binding bids and transactions, professional/legal/fiduciary conclusions, disclosure, publication and shared-memory promotion require separate authority. The optional Chief of Staff coordinates work and cannot approve these actions.

## Run and test

```sh
cd agents/investment-chair
uv sync --locked
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/investment.json --code-revision COMMIT_SHA
agents-cli info
```

Supply the actual 40-character tested commit in place of `COMMIT_SHA`. The fixtures use synthetic records and offline provider responses. The full protected native journey runs from the built Decision backend.

## Configure

| Variable | Purpose |
| --- | --- |
| `DECISION_MCP_URL` | Compatible MCP endpoint; default `http://127.0.0.1:3013/mcp`, authenticated HTTPS remotely |
| `DECISION_MCP_ACCESS_TOKEN_FILE` | Private operator-issued backend credential file |
| `DECISION_MCP_TIMEOUT_SECONDS`, `DECISION_MCP_REQUEST_TIMEOUT_SECONDS` | Installed client total and request budgets |
| `INVESTMENT_CHAIR_MODEL_CONFIG_FILE` | Private versioned provider/model/owner/limit configuration |
| `INVESTMENT_CHAIR_EVENT_CONFIG_FILE` | Private scoped event sink configuration |

For complete approved-packet qualification, use a 30-second request timeout and 45-second total timeout, above the installed verifier's 15-second budget. Native fixture children retain a separate 60-second deadline. A timeout supplies no authority to replay a dispatched action. Model and backend credentials resolve separately and stay outside prompts and logs.

Read [inputs](docs/INPUTS.md), [behavior](docs/HOW_IT_WORKS.md), [architecture](docs/ARCHITECTURE.md), [integration](docs/INTEGRATION.md), [evaluation](docs/EVALUATIONS.md), [development](docs/DEVELOPMENT.md), [hosting](docs/DEPLOYMENT.md) and [testing](docs/LOCAL_TESTING.md).
