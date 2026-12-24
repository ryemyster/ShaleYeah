# Economist employee

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

Caesar Augustus Economicus helps an economist compare financial scenarios from
reviewed forecasts and explicit assumptions. It retains source revisions,
net ownership, taxes/royalties, currency, timing and uncertainty so a human can
review the actual basis behind the numbers.

The employee uses Google's Agent Development Kit (ADK) for Python. Its mode is
**Stand-alone Agent with Progressive Disclosure (Skills)**: one specialist loads
bounded evidence when needed. It calls a separately configured
[Econobot tool server](../../servers/econobot/README.md) through MCP (Model Context
Protocol). Other compatible agents can use that same server; this employee can
use a compatible external MCP implementation.

## Run and configure

From this directory:

```sh
uv sync --locked
agents-cli info
export ECONOMIST_MODEL_CONFIG_FILE=/absolute/private/models.json
export ECONOBOT_MCP_URL=http://127.0.0.1:3002/mcp
export ECONOBOT_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token
agents-cli run
```

### Choose your model

The private model file selects the provider, the model and its limits. Seven provider families work, among
them your own gateway or a local server (`openai-compatible`). Start from the
[example](../../docs/model-providers.md) and set `owner.employeeId` to this employee's ID. Another model
needs only another file.

A 0.2.0 file also needs a passed qualification for `eval.economist`. Without it the employee does not start:
follow the [three steps](../../docs/model-providers.md) from `agents/economist`. The tests run this role's
cases on all seven families with made-up answers. That proves the connection and the limits, not that a real
model is good at the work.

### Manage your keys

Agent, optional synthesis and judge keys are separate from the key for the tools. Without a credential
configuration, each one is a private file with mode `0600`, outside the checkout. To use Vault, a keychain or
a cloud identity:

| Setting | Meaning |
| --- | --- |
| `ECONOMIST_CREDENTIAL_CONFIG_FILE` | Private settings of the [credential resolver](../../docs/credentials.md) |
| `ECONOBOT_MCP_ACCESS_TOKEN_REF` | A reference for the Econobot bearer. It replaces `ECONOBOT_MCP_ACCESS_TOKEN_FILE` |

A key that you replace is used without a restart, once the resolver's cache time has passed. An incomplete
or contradictory setup stops the start.

## Talk to it

Start it as a service, and reach it from any MCP chat client or over HTTP. It keeps the conversation,
survives a restart and shows review requests. It cannot approve or save.

1. Start Econobot over [HTTP](../../servers/econobot/docs/DEPLOYMENT.md) for one task.
2. Copy the four files in [`examples`](examples) to a private folder (`chmod 600`) and fill in the paths,
   the people and the task. The [service guide](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine)
   explains each setting. In `events.json`, `runId`, `traceId`, `scope` and `taskRevision` must equal those in
   Econobot's configuration. Econobot refuses calls without them.
3. In `tasks.json`, list every source of the task under `inputs`, as in Econobot's `task`. The employee gets
   them from Econobot before its first answer. If one is refused, the answer is `blocked` with `missing_input`,
   and no model is asked.
4. Start it:

   ```sh
   ECONOMIST_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   ECONOMIST_MODEL_CONFIG_FILE=/absolute/private/models.json \
   ECONOMIST_EVENT_CONFIG_FILE=/absolute/private/events.json \
   ECONOBOT_MCP_URL=http://127.0.0.1:3002/mcp \
   ECONOBOT_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token \
   uv run --locked python -m app.service
   ```

One service with one event file serves the one task that the file names. Run another for another task.

**If an answer is `blocked`,** three limits in `context-policy.json` are the usual reasons:

| Code | Setting |
| --- | --- |
| `context_limit` | `budget.maxTokens`. Seven sources and two scenarios need about 32 KB. For a model without a token counter, such as `openai-compatible`, [each byte counts as one token](../../docs/model-providers.md), so the example allows 96,000. `maxInputChars` of the model has to allow it too |
| `invalid_configuration` | `reservedTokens` must be at least the `maxOutputTokens` of your model |
| `stale_evidence` | `maxSourceAgeSeconds` must cover your oldest source |

A host with its own identity and policy services opens `EconomistRuntime` with its own `ContextCatalog`
instead. See [integration](docs/INTEGRATION.md).

### Give it more tools

You can attach MCP servers that you already run, for example one with your budgets, and use their tools next to
Econobot's. Write the private file described in
[attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set `ECONOMIST_TOOLS_CONFIG_FILE` to it when
you start the service. Later changes to the file need no restart.

Attached tools can only read. The Economist names the server as the origin of what it returns. It never uses it
as a cash flow, price, cost, tax, ownership share or discount rate of a scenario, or in place of Econobot's NPV,
IRR or payback. Econobot stays the only source of financial evidence and the only way to record a scenario.

### Let it remember approved scenarios

It is off until you set it up, and a person decides what is kept. That person is an **enrolled economist or
financial reviewer**: a reviewer in Econobot's review configuration and in `reviewerIds` of the memory settings.

Start from [`examples/memory.json`](examples/memory.json), set `ECONOMIST_MEMORY_CONFIG_FILE` for the service, and
follow [memory](../../sdk/employee/docs/MEMORY.md). Where that guide uses Geowiz's review command, use Econobot's,
with `ECONOBOT_CONFIG_FILE` set:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/packet.json
```

A remembered scenario helps with a question in a later task of the same asset. It never replaces the current
task's sources or prices, and the reviewer sees which ones were used.

### Let it learn from corrections

A correction that your reviewer gave on two tasks can become a lesson. The Economist only proposes it. The reviewer
reads the proposal, changes or approves it, and can withdraw it later. See
[learning](../../sdk/employee/docs/LEARNING.md), with the settings file of the memory.

A lesson is advice about how to work, such as "Name the IRR as a rate per declared period". It cannot give authority,
change a number or replace a source.

### See how it does

[Scorecards](../../evaluations/docs/scorecards.md) count approvals, rework, review time and cost of real decisions,
for each model and skill version. Take the decisions from Econobot, and the runs from the service:

```sh
node examples/review.mjs outcomes /absolute/private/reviews.json
```

`show` prints the scorecard, `alerts` lists the versions that got worse or left their limits, and `gate` answers
whether the evidence supports a version.

Start from [`examples/scorecard-policy.json`](examples/scorecard-policy.json). Its numbers show the format. **Your
economist has to choose them.** There is no baseline yet: it takes the first 20 real decisions, starting with the
[trial](docs/TRIAL.md). Until then the gate answers `insufficient_evidence`, which is never a pass.

### Let a policy approve routine scenarios

By default, a person approves every scenario. You can write a policy that approves routine ones, with your own limits,
a daily maximum and a stop switch: [approval policies](../../servers/econobot/docs/AUTONOMY.md). With
`ECONOMIST_POLICY_SAVES=enabled`, the Economist records such a scenario without a pause in the chat. Capital, offers and
bids always stay with people.

## What it knows how to do

Its instruction holds what always applies, in about 1,200 bytes. The steps are three skills, and one is read only
when a question needs it:

| Skill | For |
| --- | --- |
| `scenario-basis-review` | What a scenario assumes and rests on, the price deck next to published prices, and why an input is blocked |
| `scenario-comparison` | NPV, IRR and payback of the declared scenarios, and why a metric is unavailable |
| `scenario-review-preparation` | Drafting work and submitting it to the reviewer |

They are in [`app/skills`](app/skills), with a version and a hash for each. See
[how skills work](../../sdk/employee/docs/SKILLS.md).

## Work and human decisions

The employee may retrieve permitted inputs, calculate and compare explicit net
cash-flow scenarios, and prepare a source-linked review packet. It answers in plain
language, and says which input is missing instead of filling it in. Net present value
(NPV) discounts future money to its present value. Internal rate of return (IRR) is the
rate at which NPV is zero. Unavailable or ambiguous results stay unavailable with a reason.

A separately enrolled human inspects all inputs and approves, rejects or requests
changes to the exact scenario revision. The backend rechecks current source
rights, qualification and the bound review before saving a private scenario.
Restart and repeated continuation cannot create a second save. Native tool
confirmation is an interaction pause; it does not grant business authority.
No capital commitment, bid submission, external publication or reserves/fiscal
certification is supported.

## Check and build

```sh
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
uv run --locked python tests/eval/run_fixture_evals.py \
  --output artifacts/evals/economist.json --code-revision "$(git rev-parse HEAD)"
uv build --wheel
```

Tune the [performance profile](tests/eval/performance_profile.json),
[case dataset](tests/eval/datasets/economist-performance.json) and approved optional
rubrics through configuration. Required financial, source and authority gates
cannot be removed by configuration or a model judge. The
[evaluation guide](docs/EVALUATIONS.md) explains initial research labels and their
limits. Offline fixtures do not measure professional accuracy or time saved.

See [architecture](docs/ARCHITECTURE.md), [development](docs/DEVELOPMENT.md),
[local tests](docs/LOCAL_TESTING.md), [workflow](docs/HOW_IT_WORKS.md) and
[deployment](docs/DEPLOYMENT.md).
