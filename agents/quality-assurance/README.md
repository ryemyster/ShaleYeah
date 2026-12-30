# Quality Assurance employee

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

Testius Validatus checks data for a human data owner. It runs the approved rules on the permitted files, says which rule failed, on which row and with which value, and what could not be checked, and proposes what to do about it, through the independent [QA MCP backend](../../servers/qa-server/README.md). It corrects no data and lowers no rule.

The selected mode is **Stand-alone Agent with Progressive Disclosure (Skills)**. One specialist loads source detail on demand and keeps its own scoped working context. An enrolled data owner reviews the exact disposition and qualification evidence before it can be recorded privately, unless the owner lets a [policy](#let-a-policy-approve-routine-dispositions) approve routine ones.

## Inputs and output

The backend accepts the approved rules and the owner's disposition policy as JSON, and the data to check as tables, JSON rows or another employee's work products. Which rules count is the owner's choice. A [table of wells](../../servers/qa-server/docs/PUBLIC_DATA.md) that an agency publishes can be compared with the operator's own list. See the [input contract](../../servers/qa-server/docs/INPUTS.md).

The employee answers in plain language, and says which input is missing instead of filling it in. Only an evaluation asks for the work as JSON. A disposition keeps the result exactly as it was observed: each rule with its status, counts, defects and places. Only the action, its reason, who repairs and until when are the employee's own.

## Run and check

From this directory:

```sh
uv sync --locked
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
agents-cli info
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/qa.json --code-revision FULL_TESTED_COMMIT_SHA
```

Use the actual tested commit for the revision placeholder. Fixtures require no provider key. Full HTTP tests need a host that permits a loopback listener. A technical pass keeps professional acceptance and promotion false. See [evaluation](docs/EVALUATIONS.md). What the role is for, and why the rules are the way they are, is in the [charter](docs/ROLE.md).

### Choose your model

Set `QUALITY_ASSURANCE_MODEL_CONFIG_FILE` to a private file that selects the provider, the model and its limits. Seven provider families work, among them your own gateway or a local server (`openai-compatible`). Start from the [example](../../docs/model-providers.md) and set `owner.employeeId` to this employee's ID. Another model needs only another file.

A 0.2.0 file also needs a passed qualification for `eval.quality-assurance`. Without it the employee does not start: follow the [three steps](../../docs/model-providers.md) from `agents/quality-assurance`. The tests run this role's cases on all seven families with made-up answers. That proves the connection and the limits, not that a real model is good at the work.

### Manage your keys

The model's key and the key for the tools are separate. Without a credential configuration, each one is a private file with mode `0600`, outside the checkout. To use Vault, a keychain or a cloud identity:

| Setting | Meaning |
| --- | --- |
| `QUALITY_ASSURANCE_CREDENTIAL_CONFIG_FILE` | Private settings of the [credential resolver](../../docs/credentials.md) |
| `QA_MCP_ACCESS_TOKEN_REF` | A reference for the QA bearer. It replaces `QA_MCP_ACCESS_TOKEN_FILE` |

A key that you replace is used without a restart, once the resolver's cache time has passed. An incomplete or contradictory setup stops the start.

## Talk to it

Start it as a service, and reach it from any MCP chat client or over HTTP. It keeps the conversation, survives a restart and shows review requests. It cannot approve or save.

1. Start QA over [HTTP](../../servers/qa-server/docs/DEPLOYMENT.md) for one task.
2. Copy the files in [`examples`](examples) to a private folder (`chmod 600`) and fill in the paths, the people and the task. The [service guide](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine) explains each setting. In `events.json`, `runId`, `traceId`, `scope` and `taskRevision` must equal those in the configuration of QA, which refuses calls without them.
3. In `tasks.json`, list every source of the task under `inputs`, as in the `task` of QA. The employee gets them before its first answer. If one is refused, the answer is `blocked` with `missing_input`, and no model is asked. So a file that you expect to be missing belongs only into the `task` of QA.
4. Start it:

   ```sh
   QUALITY_ASSURANCE_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   QUALITY_ASSURANCE_MODEL_CONFIG_FILE=/absolute/private/models.json \
   QUALITY_ASSURANCE_EVENT_CONFIG_FILE=/absolute/private/events.json \
   QA_MCP_URL=http://127.0.0.1:3004/mcp \
   QA_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token \
   uv run --locked python -m app.service
   ```

One service with one event file serves the one task that the file names. Run another for another task.

**If an answer is `blocked`,** three limits in `context-policy.json` are the usual reasons:

| Code | Setting |
| --- | --- |
| `context_limit` | `budget.maxTokens`. For a model without a token counter, such as `openai-compatible`, [each byte counts as one token](../../docs/model-providers.md), so the example allows 96,000. `maxInputChars` of the model has to allow it too |
| `invalid_configuration` | `reservedTokens` must be at least the `maxOutputTokens` of your model |
| `stale_evidence` | `maxSourceAgeSeconds` must cover your oldest source |

A host with its own identity and policy services opens `QualityAssuranceRuntime` with its own `ContextCatalog` instead. See [integration](docs/INTEGRATION.md).

### Give it more tools

You can attach MCP servers that you already run, for example your data catalog, and use their tools next to those of QA. Write the private file described in [attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set `QUALITY_ASSURANCE_TOOLS_CONFIG_FILE` to it when you start the service. Later changes to the file need no restart.

Attached tools can only read. The Quality Assurance employee names the server as the origin of what it returns. It never uses it as data to check or as a reference value, or in place of QA's own result. To use such data as evidence, [add it to the task as a source](../../servers/qa-server/docs/INPUTS.md#name-the-files).

### Let it remember approved dispositions

It is off until you set it up, and a person decides what is kept. That person is the **enrolled data owner**: a reviewer in the review configuration of QA and in `reviewerIds` of the memory settings.

Start from [`examples/memory.json`](examples/memory.json), set `QUALITY_ASSURANCE_MEMORY_CONFIG_FILE` for the service, and follow [memory](../../sdk/employee/docs/MEMORY.md). Where that guide uses Geowiz's review command, use the one of QA, with `QA_CONFIG_FILE` set:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/packet.json
```

A remembered disposition helps with a question in a later task of the same asset. It never replaces the rules, the data or the policy of the current task, and an old exception never covers a new defect, and the reviewer sees which ones were used.

### Let it learn from corrections

A correction that your data owner gave on two tasks can become a lesson. The Quality Assurance employee only proposes it. The data owner reads the proposal, changes or approves it, and can withdraw it later. See [learning](../../sdk/employee/docs/LEARNING.md), with the settings file of the memory.

A lesson is advice about how to work, such as "Name the person who confirmed the exception". It cannot give authority, change a rule or a result, or replace a source.

### See how it does

[Scorecards](../../evaluations/docs/scorecards.md) count approvals, rework, review time and cost of real decisions, for each model and skill version. Take the decisions from QA, and the runs from the service:

```sh
node examples/review.mjs outcomes /absolute/private/reviews.json
```

`show` prints the scorecard, `alerts` lists the versions that got worse or left their limits, and `gate` answers whether the evidence supports a version.

Start from [`examples/scorecard-policy.json`](examples/scorecard-policy.json). Its numbers show the format. **Your data owner has to choose them.** There is no baseline yet: it takes the first 20 real decisions, starting with the [trial](docs/TRIAL.md). Until then the gate answers `insufficient_evidence`, which is never a pass.

### Let a policy approve routine dispositions

By default, a person approves every disposition. You can write a policy that approves routine ones, with a daily maximum and a stop switch: [approval policies](../../servers/qa-server/docs/AUTONOMY.md). An exception, a critical defect and a rule that did not run always wait for a person. With `QUALITY_ASSURANCE_POLICY_SAVES=enabled`, the Quality Assurance employee records an approved one without a pause in the chat. Correcting data, changing a rule, certificates and releases always stay with people.

## What it knows how to do

Its instruction holds what always applies, in about 1,600 bytes. The steps are three skills, and one is read only when a question needs it:

| Skill | For |
| --- | --- |
| `quality-check-review` | Running the rules, and what the status, the counts and the rates mean |
| `quality-defect-review` | Which rule failed, on which row, with which values, and how two files differ |
| `quality-disposition-preparation` | Proposing a repair, a delay or an exception, and submitting it to the data owner |

They are in [`app/skills`](app/skills), with a version and a hash for each. See [how skills work](../../sdk/employee/docs/SKILLS.md).

## Review and retained context

`QualityAssuranceRuntime.open` embeds the installed employee runtime with an operator-owned context catalog and current source-authority callbacks. The service does this for you. `agents-cli run` starts the plain agent, which forgets everything when it stops. Verified backend work can enter private review context. Raw model output cannot promote itself to shared knowledge.

Human inspection, change requests, rejection and approval use the separate [review API/CLI](../../servers/qa-server/docs/INTEGRATION.md). Installed qualification precedes approval and recording. Private recording corrects no data and certifies nothing. The failed rule stays failed. Reviewer enrollment is operator-attested, not automated license verification.

See [architecture](docs/ARCHITECTURE.md), [integration](docs/INTEGRATION.md), [local testing](docs/LOCAL_TESTING.md) and [deployment](docs/DEPLOYMENT.md).
