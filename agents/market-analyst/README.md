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
The enrolled commercial owner reviews the exact sources, assumptions and scenario packet
before it can be recorded privately, or lets a [policy](#let-a-policy-approve-routine-packets) approve routine ones. Recording supplies no trading, contract,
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

## Talk to it

Start it as a service, and reach it from any MCP chat client or over HTTP. It keeps the conversation, survives a restart and shows review requests. It cannot approve or save.

1. Start Market over [HTTP](../../servers/market/docs/DEPLOYMENT.md#protected-http) for one task.
2. Copy the files in [`examples`](examples) to a private folder (`chmod 600`) and fill in the paths, the people and the task. The [service guide](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine) explains each setting. In `events.json`, `runId`, `traceId`, `scope` and `taskRevision` must equal those in the configuration of Market, which refuses calls without them.
3. In `tasks.json`, list every source of the task under `inputs`, as in the `task` of Market. The employee gets them before its first answer. If one is refused, the answer is `blocked` with `missing_input`, and no model is asked.
4. Start it:

   ```sh
   MARKET_ANALYST_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   MARKET_ANALYST_MODEL_CONFIG_FILE=/absolute/private/models.json \
   MARKET_ANALYST_EVENT_CONFIG_FILE=/absolute/private/events.json \
   MARKET_MCP_URL=http://127.0.0.1:3007/mcp \
   MARKET_MCP_ACCESS_TOKEN_FILE=/absolute/private/mcp-token \
   uv run --locked python -m app.service
   ```

One service with one event file serves the one task that the file names. Run another for another task. A remote address of Market needs HTTPS.

**If an answer is `blocked`,** three limits in `context-policy.json` are the usual reasons:

| Code | Setting |
| --- | --- |
| `context_limit` | `budget.maxTokens`. For a model without a token counter, such as `openai-compatible`, [each byte counts as one token](../../docs/model-providers.md), so the example allows 96,000. `maxInputChars` of the model has to allow it too |
| `invalid_configuration` | `reservedTokens` must be at least the `maxOutputTokens` of your model |
| `stale_evidence` | `maxSourceAgeSeconds` must cover your oldest source |

`agents-cli run` starts the plain agent, which forgets everything when it stops. A host with its own identity and policy services opens `MarketAnalystRuntime` with its own `ContextCatalog`. See [integration](docs/INTEGRATION.md).

### Give it more tools

You can attach MCP servers that you already run, for example one with your sales contracts, and use their tools next to those of Market. Write the private file described in [attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set `MARKET_ANALYST_TOOLS_CONFIG_FILE` to it when you start the service. Later changes to the file need no restart.

Attached tools can only read. The Market Analyst names the server as the origin of what it returns. It never uses it as a price, a differential, a heat content or a scenario, or in place of Market's calculation. To use such data as evidence, [add it to the task as a source](../../servers/market/docs/EMPLOYEE_WORKFLOW.md#name-the-three-files).

### Let it remember approved packets

It is off until you set it up, and a person decides what is kept. That person is the **enrolled commercial owner**: a reviewer in the review configuration of Market and in `reviewerIds` of the memory settings.

Start from [`examples/memory.json`](examples/memory.json), set `MARKET_ANALYST_MEMORY_CONFIG_FILE` for the service, and follow [memory](../../sdk/employee/docs/MEMORY.md). Where that guide uses Geowiz's review command, use the one of Market, with `MARKET_CONFIG_FILE` set:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/packet.json
```

A remembered packet helps with a question in a later task of the same asset. It never replaces the mandate, the prices or the scenarios of the current task, and the reviewer sees which ones were used.

### Let it learn from corrections

A correction that your commercial owner gave on two tasks can become a lesson. The Market Analyst only proposes it. The owner reads the proposal, changes or approves it, and can withdraw it later. See [learning](../../sdk/employee/docs/LEARNING.md), with the settings file of the memory.

A lesson is advice about how to work, such as "Name the months that a mean differential covers". It cannot give authority, hold a price, or replace a source.

### See how it does

[Scorecards](../../evaluations/docs/scorecards.md) count approvals, rework, review time and cost of real decisions, for each model and skill version. Take the decisions from Market, and the runs from the service:

```sh
node examples/review.mjs outcomes /absolute/private/reviews.json
```

`show` prints the scorecard, `alerts` lists the versions that got worse or left their limits, and `gate` answers whether the evidence supports a version.

Start from [`examples/scorecard-policy.json`](examples/scorecard-policy.json). Its numbers show the format. **Your commercial owner has to choose them.** There is no baseline yet: it takes the first 20 real decisions, starting with the [trial](docs/TRIAL.md). Until then the gate answers `insufficient_evidence`, which is never a pass.

### Let a policy approve routine packets

By default, a person approves every packet. You can write a policy that approves routine ones, with limits, a daily maximum and a stop switch: [approval policies](../../servers/market/docs/AUTONOMY.md). With `MARKET_ANALYST_POLICY_SAVES=enabled`, the Market Analyst records an approved one without a pause in the chat. A policy approves no price deck: using the prices, trading, signing and bidding always stay with people.

## What it knows how to do

Its instruction holds what always applies, in about 1,300 bytes. The steps are three skills, and one is read only when a question needs it:

| Skill | For |
| --- | --- |
| `price-comparison` | What the operator was paid beside a benchmark or a regional average, and why a price is missing |
| `scenario-review` | The operator's future price scenarios, beside the prices of the past |
| `market-review-preparation` | Writing a packet and submitting it to the commercial owner |

They are in [`app/skills`](app/skills), with a version and a hash for each. See [how skills work](../../sdk/employee/docs/SKILLS.md).

## Workflow and tools

| Tool | Purpose |
| --- | --- |
| `read_market_inputs` | Discover the authorized mandate, source revisions, series metadata and scenario inventory |
| `read_market_source` | Read bounded exact source pages |
| `calculate_market_scenarios` | Inspect period alignment, applicable gas conversion and scenario arithmetic |
| `draft_market_scenario` | Turn a title, a summary and limitations into a packet. Market adds the prices of the mandate and lists the gaps |
| `prepare_market_review` | Submit the same words for review. Market drafts again, and its own draft goes to the reviewer |
| `market_review_status` | Read current review state after revision or restart |
| `record_market_scenarios` | Record only the exact approved and currently qualified private packet |

The employee answers in plain language, and says which input is missing. Only an evaluation
asks for the work as JSON, with exactly `work` and `market` from the latest draft.
Native tool confirmation cannot grant human approval. A changed source, task,
permission or reviewed assumption invalidates earlier continuation.

## Verify

```sh
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/market.json --code-revision FULL_TESTED_COMMIT_SHA
```

The [evaluation guide](docs/EVALUATIONS.md) explains the configurable scorecard,
frozen references, actual-output grading and installed qualification. The full
native HTTP journey and independent package/container checks are required by the
owning CI job. Fictional prices and scripted provider responses establish
technical boundaries; they do not establish live-model quality, commercial
accuracy or vendor entitlement. The [trial](docs/TRIAL.md) with a commercial owner is still open.

See [architecture](docs/ARCHITECTURE.md), [local testing](docs/LOCAL_TESTING.md),
[development](docs/DEVELOPMENT.md) and [deployment](docs/DEPLOYMENT.md).
