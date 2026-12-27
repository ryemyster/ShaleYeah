# Development Planner

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

Architectus Developmentus prepares a development packet for a human asset owner. It reads the supplied plan, documents and constraints, explains options, schedules, quoted costs and reported progress, and proposes observations and questions with quotes, through the independent [Development MCP backend](../../servers/development/README.md).

The selected mode is **Stand-alone Agent with Progressive Disclosure (Skills)**. One specialist loads source detail on demand and keeps its own scoped working context. An enrolled asset owner reviews the exact packet and qualification evidence before it can be recorded privately, unless the owner lets a [policy](#let-a-policy-approve-routine-packets) approve routine ones.

## Inputs and output

The backend accepts three exact JSON exports: the plan with its activities and options, the documents with rigs, permits, rates and reports, and a policy that says what is required. Durations, rigs, permits, quotes and reports are statements of the operator. A [table of published permit dates](../../servers/development/docs/PUBLIC_DATA.md) can stand beside them, and changes nothing. See the [input contract](../../servers/development/docs/INPUTS.md).

The employee answers in plain language, and says which input is missing instead of filling it in. Only an evaluation asks for the work as JSON. The packet keeps infeasible options with their reason, exact amounts and days, original quotes, missing reports, questions and conflicts. A feasible schedule is no proof of the best one.

## Run and check

From this directory:

```sh
uv sync --locked
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
agents-cli info
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/development.json --code-revision FULL_TESTED_COMMIT_SHA
```

Use the actual tested commit for the revision placeholder. Fixtures require no provider key. Full HTTP tests need a host that permits a loopback listener. A technical pass keeps professional acceptance and promotion false. See [evaluation](docs/EVALUATIONS.md).

### Choose your model

Set `DEVELOPMENT_PLANNER_MODEL_CONFIG_FILE` to a private file that selects the provider, the model and its limits. Seven provider families work, among them your own gateway or a local server (`openai-compatible`). Start from the [example](../../docs/model-providers.md) and set `owner.employeeId` to this employee's ID. Another model needs only another file.

A 0.2.0 file also needs a passed qualification for `eval.development-planner`. Without it the employee does not start: follow the [three steps](../../docs/model-providers.md) from `agents/development-planner`. The tests run this role's cases on all seven families with made-up answers. That proves the connection and the limits, not that a real model is good at the work.

### Manage your keys

The model's key and the key for the tools are separate. Without a credential configuration, each one is a private file with mode `0600`, outside the checkout. To use Vault, a keychain or a cloud identity:

| Setting | Meaning |
| --- | --- |
| `DEVELOPMENT_PLANNER_CREDENTIAL_CONFIG_FILE` | Private settings of the [credential resolver](../../docs/credentials.md) |
| `DEVELOPMENT_MCP_ACCESS_TOKEN_REF` | A reference for the Development bearer. It replaces `DEVELOPMENT_MCP_ACCESS_TOKEN_FILE` |

A key that you replace is used without a restart, once the resolver's cache time has passed. An incomplete or contradictory setup stops the start.

## Talk to it

Start it as a service, and reach it from any MCP chat client or over HTTP. It keeps the conversation, survives a restart and shows review requests. It cannot approve or save.

1. Start Development over [HTTP](../../servers/development/docs/DEPLOYMENT.md) for one task.
2. Copy the files in [`examples`](examples) to a private folder (`chmod 600`) and fill in the paths, the people and the task. The [service guide](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine) explains each setting. In `events.json`, `runId`, `traceId`, `scope` and `taskRevision` must equal those in the configuration of Development, which refuses calls without them.
3. In `tasks.json`, list every source of the task under `inputs`, as in the `task` of Development. The employee gets them before its first answer. If one is refused, the answer is `blocked` with `missing_input`, and no model is asked.
4. Start it:

   ```sh
   DEVELOPMENT_PLANNER_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   DEVELOPMENT_PLANNER_MODEL_CONFIG_FILE=/absolute/private/models.json \
   DEVELOPMENT_PLANNER_EVENT_CONFIG_FILE=/absolute/private/events.json \
   DEVELOPMENT_MCP_URL=http://127.0.0.1:3011/mcp \
   DEVELOPMENT_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token \
   uv run --locked python -m app.service
   ```

One service with one event file serves the one task that the file names. Run another for another task.

**If an answer is `blocked`,** three limits in `context-policy.json` are the usual reasons:

| Code | Setting |
| --- | --- |
| `context_limit` | `budget.maxTokens`. For a model without a token counter, such as `openai-compatible`, [each byte counts as one token](../../docs/model-providers.md), so the example allows 96,000. `maxInputChars` of the model has to allow it too |
| `invalid_configuration` | `reservedTokens` must be at least the `maxOutputTokens` of your model |
| `stale_evidence` | `maxSourceAgeSeconds` must cover your oldest source |

A host with its own identity and policy services opens `DevelopmentPlannerRuntime` with its own `ContextCatalog` instead. See [integration](docs/INTEGRATION.md).

### Give it more tools

You can attach MCP servers that you already run, for example your rig calendar, and use their tools next to those of Development. Write the private file described in [attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set `DEVELOPMENT_PLANNER_TOOLS_CONFIG_FILE` to it when you start the service. Later changes to the file need no restart.

Attached tools can only read. The Development Planner names the server as the origin of what it returns. It never uses it as a duration, a rig, a permit state, a cost or a progress report, to make an option feasible, or in place of Development's packet. To use such data as evidence, [add it to the task as a source](../../servers/development/docs/INPUTS.md#name-the-three-files).

### Let it remember approved packets

It is off until you set it up, and a person decides what is kept. That person is the **enrolled asset owner**: a reviewer in the review configuration of Development and in `reviewerIds` of the memory settings.

Start from [`examples/memory.json`](examples/memory.json), set `DEVELOPMENT_PLANNER_MEMORY_CONFIG_FILE` for the service, and follow [memory](../../sdk/employee/docs/MEMORY.md). Where that guide uses Geowiz's review command, use the one of Development, with `DEVELOPMENT_CONFIG_FILE` set:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/packet.json
```

A remembered packet helps with a question in a later task of the same asset. It never replaces the plan, the documents or the policy of the current task, and the reviewer sees which ones were used.

### Let it learn from corrections

A correction that your asset owner gave on two tasks can become a lesson. The Development Planner only proposes it. The asset owner reads the proposal, changes or approves it, and can withdraw it later. See [learning](../../sdk/employee/docs/LEARNING.md), with the settings file of the memory.

A lesson is advice about how to work, such as "Name the resource that delays each activity". It cannot give authority, change a date or a cost, or replace a document or a source.

### See how it does

[Scorecards](../../evaluations/docs/scorecards.md) count approvals, rework, review time and cost of real decisions, for each model and skill version. Take the decisions from Development, and the runs from the service:

```sh
node examples/review.mjs outcomes /absolute/private/reviews.json
```

`show` prints the scorecard, `alerts` lists the versions that got worse or left their limits, and `gate` answers whether the evidence supports a version.

Start from [`examples/scorecard-policy.json`](examples/scorecard-policy.json). Its numbers show the format. **Your asset owner has to choose them.** There is no baseline yet: it takes the first 20 real decisions, starting with the [trial](docs/TRIAL.md). Until then the gate answers `insufficient_evidence`, which is never a pass.

### Let a policy approve routine packets

By default, a person approves every packet. You can write a policy that approves routine ones, with a daily maximum and a stop switch: [approval policies](../../servers/development/docs/AUTONOMY.md). A packet that asks the asset owner something always waits for a person. With `DEVELOPMENT_PLANNER_POLICY_SAVES=enabled`, the Development Planner records an approved one without a pause in the chat. Adopting a plan, sanction, an AFE, funding, vendors and field work always stay with people.

## What it knows how to do

Its instruction holds what always applies, in about 1,900 bytes. The steps are three skills, and one is read only when a question needs it:

| Skill | For |
| --- | --- |
| `development-schedule-review` | Options, activities, rigs, permits, milestones, quoted costs and the budget |
| `development-progress-review` | Reported progress, delays, the words of a document, public permit records, exceptions, and why an input is blocked |
| `development-review-preparation` | Writing a packet and submitting it to the asset owner |

They are in [`app/skills`](app/skills), with a version and a hash for each. See [how skills work](../../sdk/employee/docs/SKILLS.md).

## Review and retained context

`DevelopmentPlannerRuntime.open` embeds the installed employee runtime with an operator-owned context catalog and current source-authority callbacks. The service does this for you. `agents-cli run` starts the plain agent, which forgets everything when it stops. Verified backend work can enter private review context. Raw model output cannot promote itself to shared knowledge.

Human inspection, change requests, rejection and approval use the separate [review API/CLI](../../servers/development/docs/INTEGRATION.md). Installed qualification precedes approval and recording. Private recording adopts no development plan, and grants no sanction, AFE or funding, vendor commitment, field work, filing, safety certification or professional acceptance. Reviewer enrollment is operator-attested, not automated license verification.

See [architecture](docs/ARCHITECTURE.md), [integration](docs/INTEGRATION.md), [local testing](docs/LOCAL_TESTING.md) and [deployment](docs/DEPLOYMENT.md).
