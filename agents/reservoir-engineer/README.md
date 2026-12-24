# Reservoir Engineer employee

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

Lucius Technicus Engineer helps a reservoir engineer reconcile production evidence
and compare declared decline-curve alternatives. It preserves well/completion
identities, operating assumptions, source revisions, units, history coverage and
observed diagnostics for human review.

The employee uses Google's Agent Development Kit (ADK) for Python. Its mode is
**Stand-alone Agent with Progressive Disclosure (Skills)**: one specialist loads
bounded evidence when needed. It calls the independently runnable
[Curve-smith MCP server](../../servers/curve-smith/README.md). Compatible external
MCP implementations can supply the same tools.

## Run and configure

From this directory:

```sh
uv sync --locked
agents-cli info
export RESERVOIR_ENGINEER_MODEL_CONFIG_FILE=/absolute/private/models.json
export CURVE_SMITH_MCP_URL=http://127.0.0.1:3004/mcp
export CURVE_SMITH_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token
agents-cli run
```

### Choose your model

The private model file selects the provider, the model and its limits. Seven provider families work, among
them your own gateway or a local server (`openai-compatible`). Start from the
[example](../../docs/model-providers.md) and set `owner.employeeId` to this employee's ID. Another model
needs only another file.

A 0.2.0 file also needs a passed qualification for `eval.reservoir-engineer`. Without it the employee does
not start: follow the [three steps](../../docs/model-providers.md) from `agents/reservoir-engineer`. The
tests run this role's cases on all seven families with made-up answers. That proves the connection and the
limits, not that a real model is good at the work.

### Manage your keys

Agent, optional synthesis and judge keys are separate from the key for the tools. Without a credential
configuration, each one is a private file with mode `0600`. To use Vault, a keychain or a cloud identity:

| Setting | Meaning |
| --- | --- |
| `RESERVOIR_ENGINEER_CREDENTIAL_CONFIG_FILE` | Private settings of the [credential resolver](../../docs/credentials.md) |
| `CURVE_SMITH_MCP_ACCESS_TOKEN_REF` | A reference for the Curve-smith bearer. It replaces `CURVE_SMITH_MCP_ACCESS_TOKEN_FILE` |

A key that you replace is used without a restart, once the resolver's cache time has passed. An incomplete
or contradictory setup stops the start.

## Talk to it

Start it as a service, and reach it from any MCP chat client or over HTTP. It keeps the conversation,
survives a restart and shows review requests. It cannot approve or save.

1. Start Curve-smith over [HTTP](../../servers/curve-smith/README.md#run-and-configure) for one task.
2. Copy the four files in [`examples`](examples) to a private folder (`chmod 600`) and fill in the paths,
   the people and the task. The [service guide](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine)
   explains each setting. In `events.json`, `runId`, `traceId`, `scope` and `taskRevision` must equal those in
   Curve-smith's configuration. Curve-smith refuses calls without them.
   In `context-policy.json`, `reservedTokens` must be at least the `maxOutputTokens` of your model (otherwise
   `invalid_configuration`), and `maxSourceAgeSeconds` must cover your oldest source (otherwise
   `stale_evidence`). Published monthly files are often many months old.
3. In `tasks.json`, list the three sources of the task under `inputs`, as in Curve-smith's `task`. The
   employee gets them from Curve-smith before its first answer. If one is refused, the answer is `blocked`
   with `missing_input`, and no model is asked.
4. Start it:

   ```sh
   RESERVOIR_ENGINEER_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   RESERVOIR_ENGINEER_MODEL_CONFIG_FILE=/absolute/private/models.json \
   RESERVOIR_ENGINEER_EVENT_CONFIG_FILE=/absolute/private/events.json \
   CURVE_SMITH_MCP_URL=http://127.0.0.1:3004/mcp \
   CURVE_SMITH_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token \
   uv run --locked python -m app.service
   ```

One service with one event file serves the one task that the file names. Run another for another task.

A host with its own identity and policy services opens `ReservoirEngineerRuntime` with its own
`ContextCatalog` instead. See [integration](docs/INTEGRATION.md).

### Give it more tools

You can attach MCP servers that you already run, for example one with pressure measurements, and use their
tools next to Curve-smith's. Write the private file described in
[attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set
`RESERVOIR_ENGINEER_TOOLS_CONFIG_FILE` to it when you start the service. Later changes to the file need no
restart.

Attached tools can only read. The Reservoir Engineer names the server as the origin of what it returns, and
never uses it as a rate, volume, date, unit or producing day of a well, or as a forecast assumption.
Curve-smith stays the only source of production evidence and the only way to record a forecast.

### Let it remember, learn and be measured

All three are off until you set them up, and a person decides each step. The person is an **enrolled reservoir
engineer**: a reviewer in Curve-smith's review configuration and in `reviewerIds` of the memory settings.

| What | How |
| --- | --- |
| **Remember approved forecasts** in later tasks of the same asset | Start from [`examples/memory.json`](examples/memory.json), set `RESERVOIR_ENGINEER_MEMORY_CONFIG_FILE` for the service, and follow [memory](../../sdk/employee/docs/MEMORY.md) |
| **Learn from a correction** that you gave on two tasks | [Learning](../../sdk/employee/docs/LEARNING.md), with the same settings file |
| **See how it does** over time, by model and skill version | [Scorecards](../../evaluations/docs/scorecards.md), starting from [`examples/scorecard-policy.json`](examples/scorecard-policy.json) |

Where these guides use Geowiz's review command, use Curve-smith's, with `CURVE_SMITH_CONFIG_FILE` set:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/packet.json
node examples/review.mjs outcomes /absolute/private/reviews.json
```

A remembered forecast helps with a question. It never replaces the current task's sources, and the reviewer sees
which ones were used. The numbers in the scorecard policy show the format. **Your engineer has to choose them**,
and there is no baseline yet: it takes the first 20 real decisions. Until then the gate answers
`insufficient_evidence`, which is never a pass.

### Let a policy approve routine forecasts

By default, a person approves every forecast. You can write a policy that approves routine ones, with your own
limits, a daily maximum and a stop switch: [approval policies](../../servers/curve-smith/docs/AUTONOMY.md).
With `RESERVOIR_ENGINEER_POLICY_SAVES=enabled`, the Reservoir Engineer records such a forecast without a
pause in the chat. Certifying reserves, field controls and capital always stay with people.

### How it works

Its instruction holds what always applies, in about 1,000 bytes. The steps are three skills in
[`app/skills`](app/skills), and it loads one when a question needs it:

| Skill | For |
| --- | --- |
| `production-history-review` | What a history covers, its gaps and shut-ins |
| `forecast-comparison` | Comparing the declared forecasts, and why a fit failed |
| `forecast-review-preparation` | Drafting work and submitting it to the reviewer |

It answers in plain language. To submit work, it names the task, the forecasts and a revision, and Curve-smith's
own draft goes to the reviewer. The model never copies it. Loading a skill takes one
more model request, so allow for it in `maxRequests`.

## Work and human decisions

The employee may read permitted production inputs, compare fixed-b Arps
alternatives, calculate finite modeled and future-only volumes, and draft a
source-linked review packet. b is a declared assumption. Training and held-out
observations remain separate; fit statistics and history counts are observed,
and uncertainty remains unavailable without a calibrated model. Missing, stale,
conflicting or unsupported inputs must be surfaced. Annual totals, lease totals,
period volumes and instantaneous daily rates are distinct inputs.

A separately enrolled human
inspects the exact sources, assumptions, work, context and evaluation revisions,
then approves, rejects or requests changes. The backend rechecks source rights,
installed qualification and exact review before an idempotent private save.
Native confirmation cannot grant that approval. Reserves certification, field
operation, capital commitment and external publication are unsupported.

## Check and build

```sh
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/reservoir.json --code-revision "$(git rev-parse HEAD)"
uv build --wheel
```

The [performance profile](tests/eval/performance_profile.json) configures freshness,
numerical tolerances and expected tool usage over a hash-bound
[dataset](tests/eval/datasets/reservoir-performance.json) of 26 cases. Four of them use monthly volumes with
shut-in, partial and unreported months. Mandatory numerical,
source and authority gates cannot be removed or overridden by a model judge.
The initial synthetic labels are provisional technical controls; they do not
measure field accuracy, professional correctness or time saved.

See [architecture](docs/ARCHITECTURE.md), [development](docs/DEVELOPMENT.md),
[local testing](docs/LOCAL_TESTING.md), [evaluations](docs/EVALUATIONS.md),
[workflow](docs/HOW_IT_WORKS.md), [deployment](docs/DEPLOYMENT.md) and the checklist for the
[trial with an engineer](docs/TRIAL.md).
