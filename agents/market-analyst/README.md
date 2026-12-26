# Market Analyst

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

Mercatus Analyticus helps a commercial owner compare dated benchmark and regional
realized prices, inspect unit conversions and prepare explicit price scenarios.
All calculations come from the separate [Market MCP backend](../../servers/market).
Missing or stale inputs remain gaps. Future scenario prices remain assumptions.
The operator can add [prices that the government publishes](../../servers/market/docs/PUBLIC_DATA.md),
such as what producers of a state were paid on average. They explain the operator's
own price and never replace it.

The agent uses **Stand-alone Agent with Progressive Disclosure (Skills)**: one
native ADK agent requests bounded source detail and backend tools as needed.
The enrolled human reviews the exact sources, assumptions and scenario packet
before it can be recorded privately. Recording supplies no trading, contract,
bid or capital authority.

## Install and configure

From this package:

```sh
uv sync --locked
agents-cli info
```

### Choose your model

Set `MARKET_ANALYST_MODEL_CONFIG_FILE` to a private file that selects the provider, the model and its limits. Seven provider families work, among them your own gateway or a local server (`openai-compatible`). Start from the [example](../../docs/model-providers.md) and set `owner.employeeId` to this employee's ID. Another model needs only another file.

A 0.2.0 file also needs a passed qualification for `eval.market-analyst`. Without it the employee does not start: follow the [three steps](../../docs/model-providers.md) from `agents/market-analyst`. The tests run this role's cases on all seven families with made-up answers. That proves the connection and the limits, not that a real model is good at the work.

### Manage your keys

The model's key and the key for the tools are separate. Without a credential configuration, each one is a private file with mode `0600`, outside the checkout. To use Vault, a keychain or a cloud identity:

| Setting | Meaning |
| --- | --- |
| `MARKET_ANALYST_CREDENTIAL_CONFIG_FILE` | Private settings of the [credential resolver](../../docs/credentials.md) |
| `MARKET_MCP_ACCESS_TOKEN_REF` | A reference for the Market bearer. It replaces `MARKET_MCP_ACCESS_TOKEN_FILE` |

A key that you replace is used without a restart, once the resolver's cache time has passed. An incomplete or contradictory setup stops the start.

### Run it

Start the backend with its [deployment guide](../../servers/market/docs/DEPLOYMENT.md). `MARKET_MCP_URL` is its address, `http://127.0.0.1:3007/mcp` unless you set another. A remote address needs HTTPS.

```sh
MARKET_ANALYST_MODEL_CONFIG_FILE=/absolute/private/models.json \
MARKET_MCP_ACCESS_TOKEN_FILE=/absolute/private/mcp-token \
agents-cli run "Inspect the assigned market task and prepare its dated scenarios for human review"
```

Ordinary ADK chat exposes the role tools. For durable employee work, the trusted
host opens `MarketAnalystRuntime` with a scoped `ContextCatalog`, current task,
source authorization and retention policy; see [integration](docs/INTEGRATION.md).
A chat history or model-supplied context is insufficient for protected review.

## Workflow and tools

| Tool | Purpose |
| --- | --- |
| `read_market_inputs` | Discover the authorized mandate, source revisions, series metadata and scenario inventory |
| `read_market_source` | Read bounded exact source pages |
| `calculate_market_scenarios` | Inspect period alignment, applicable gas conversion and scenario arithmetic |
| `draft_market_scenario` | Turn a title, a summary and limitations into a packet. Market adds the prices of the mandate and lists the gaps |
| `prepare_market_review` | Submit the same words for review. Market drafts again, and its own draft goes to the reviewer |
| `market_review_status` | Read current review state after revision or restart |
| `record_market_scenarios` | Record only the exact currently qualified, human-approved private packet |

The successful final response contains exactly `work` and `market`, copied from
the latest successful draft. An inaccessible input produces an explicit deferral.
Native tool confirmation cannot grant human approval. A changed source, task,
permission or reviewed assumption invalidates earlier continuation.

## Verify

```sh
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
uv run --locked python tests/eval/run_fixture_evals.py --output /private/tmp/NEW-market-fixtures.json
```

The [evaluation guide](docs/EVALUATIONS.md) explains the configurable scorecard,
frozen references, actual-output grading and installed qualification. The full
native HTTP journey and independent package/container checks are required by the
owning CI job. Fictional prices and scripted provider responses establish
technical boundaries; they do not establish live-model quality, commercial
accuracy, vendor entitlement or final human MVP acceptance.

See [architecture](docs/ARCHITECTURE.md), [local testing](docs/LOCAL_TESTING.md),
[development](docs/DEVELOPMENT.md) and [deployment](docs/DEPLOYMENT.md).
