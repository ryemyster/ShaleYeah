# Reporter employee

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

Scriptor Reporticus Maximus turns work that other employees prepared and their reviewers approved into a private report for a human report owner. It says who states a value, in which unit, and whether it is measured, assumed or unknown, and it leaves out nothing that is open, through the independent [Reporter MCP backend](../../servers/reporter/README.md). It publishes nothing and decides about no investment.

The selected mode is **Stand-alone Agent with Progressive Disclosure (Skills)**. One specialist loads source detail on demand and keeps its own scoped working context. An enrolled report owner reviews the exact report and qualification evidence before it is kept in the private place, unless the owner lets a [policy](#let-a-policy-approve-routine-reports) approve routine ones.

## Inputs and output

The backend needs one file with the owner's requirements (audience, purpose, disclosures, and how old evidence may be) and one file for each reviewed work. The reviewer of the other employee [shares it](../../servers/reporter/docs/INPUTS.md#get-reviewed-work) with one command. No outside data source is needed: public data reaches a report through the employee who examined it.

The employee answers in plain language, and says which input is missing instead of filling it in. Only an evaluation asks for the work as JSON. The backend writes every value, assumption, open point and disclosure from the sources. Only the summary and the choice of highlights are the employee's own, and a number in the summary has to stand in a source.

## Run and check

From this directory:

```sh
uv sync --locked
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
agents-cli info
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/reporter.json --code-revision FULL_TESTED_COMMIT_SHA
```

Use the actual tested commit for the revision placeholder. Fixtures require no provider key. Full HTTP tests need a host that permits a loopback listener. A technical pass keeps professional acceptance and promotion false. See [evaluation](docs/EVALUATIONS.md). What a report owner needs, and the research behind it, is in the [role matrix](../../docs/employee-role-matrix.md#reporter).

### Choose your model

Set `REPORTER_MODEL_CONFIG_FILE` to a private file that selects the provider, the model and its limits. Seven provider families work, among them your own gateway or a local server (`openai-compatible`). Start from the [example](../../docs/model-providers.md) and set `owner.employeeId` to this employee's ID. Another model needs only another file.

A 0.2.0 file also needs a passed qualification for `eval.reporter`. Without it the employee does not start: follow the [three steps](../../docs/model-providers.md) from `agents/reporter-agent`. The tests run this role's cases on all seven families with made-up answers. That proves the connection and the limits, not that a real model is good at the work.

### Manage your keys

The model's key and the key for the tools are separate. Without a credential configuration, each one is a private file with mode `0600`, outside the checkout. To use Vault, a keychain or a cloud identity:

| Setting | Meaning |
| --- | --- |
| `REPORTER_CREDENTIAL_CONFIG_FILE` | Private settings of the [credential resolver](../../docs/credentials.md) |
| `REPORTER_MCP_ACCESS_TOKEN_REF` | A reference for the Reporter bearer. It replaces `REPORTER_MCP_ACCESS_TOKEN_FILE` |

A key that you replace is used without a restart, once the resolver's cache time has passed. An incomplete or contradictory setup stops the start.

## Talk to it

Start it as a service, and reach it from any MCP chat client or over HTTP. It keeps the conversation, survives a restart and shows review requests. It cannot approve or save.

1. Start the Reporter server over [HTTP](../../servers/reporter/docs/DEPLOYMENT.md) for one task.
2. Copy the files in [`examples`](examples) to a private folder (`chmod 600`) and fill in the paths, the people and the task. The [service guide](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine) explains each setting. In `events.json`, `runId`, `traceId`, `scope` and `taskRevision` must equal those in the configuration of the server, which refuses calls without them.
3. In `tasks.json`, list every source of the task under `inputs`, as in the `task` of the server. The employee gets them before its first answer. If one is refused, the answer is `blocked` with `missing_input`, and no model is asked. The server makes no report without one of its files either.
4. Start it:

   ```sh
   REPORTER_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   REPORTER_MODEL_CONFIG_FILE=/absolute/private/models.json \
   REPORTER_EVENT_CONFIG_FILE=/absolute/private/events.json \
   REPORTER_MCP_URL=http://127.0.0.1:3009/mcp \
   REPORTER_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token \
   uv run --locked python -m app.service
   ```

One service with one event file serves the one task that the file names. Run another for another task.

**If an answer is `blocked`,** three limits in `context-policy.json` are the usual reasons:

| Code | Setting |
| --- | --- |
| `context_limit` | `budget.maxTokens`. For a model without a token counter, such as `openai-compatible`, [each byte counts as one token](../../docs/model-providers.md), so the example allows 96,000. `maxInputChars` of the model has to allow it too |
| `invalid_configuration` | `reservedTokens` must be at least the `maxOutputTokens` of your model |
| `stale_evidence` | `maxSourceAgeSeconds` must cover your oldest source |

A host with its own identity and policy services opens `ReporterRuntime` with its own `ContextCatalog` instead. See [integration](docs/INTEGRATION.md).

### Give it more tools

You can attach MCP servers that you already run, for example your document library, and use their tools next to those of the Reporter server. Write the private file described in [attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set `REPORTER_TOOLS_CONFIG_FILE` to it when you start the service. Later changes to the file need no restart.

Attached tools can only read. The Reporter employee names the server as the origin of what it returns. It never uses it as a value of the report or as reviewed work, or to fill a gap. To use such data in a report, let the employee whose field it is examine it, and [share the approved work](../../servers/reporter/docs/INPUTS.md#get-reviewed-work).

### Let it remember approved reports

It is off until you set it up, and a person decides what is kept. That person is the **enrolled report owner**: a reviewer in the review configuration of the server and in `reviewerIds` of the memory settings.

Start from [`examples/memory.json`](examples/memory.json), set `REPORTER_MEMORY_CONFIG_FILE` for the service, and follow [memory](../../sdk/employee/docs/MEMORY.md). Where that guide uses Geowiz's review command, use the one of the Reporter, with `REPORTER_CONFIG_FILE` set:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/packet.json
```

A remembered report helps with a question in a later task of the same asset. It never replaces the reviewed work of the current task, and the reviewer sees which ones were used.

### Let it learn from corrections

A correction that your report owner gave on two tasks can become a lesson. The Reporter employee only proposes it. The report owner reads the proposal, changes or approves it, and can withdraw it later. See [learning](../../sdk/employee/docs/LEARNING.md), with the settings file of the memory.

A lesson is advice about how to work, such as "Say in the summary what is still open". It cannot give authority, change a value, or replace a source.

### See how it does

[Scorecards](../../evaluations/docs/scorecards.md) count approvals, rework, review time and cost of real decisions, for each model and skill version. Take the decisions from the Reporter server, and the runs from the service:

```sh
node examples/review.mjs outcomes /absolute/private/reviews.json
```

`show` prints the scorecard, `alerts` lists the versions that got worse or left their limits, and `gate` answers whether the evidence supports a version.

Start from [`examples/scorecard-policy.json`](examples/scorecard-policy.json). Its numbers show the format. **Your report owner has to choose them.** There is no baseline yet: it takes the first 20 real decisions, starting with the [trial](docs/TRIAL.md). Until then the gate answers `insufficient_evidence`, which is never a pass.

### Let a policy approve routine reports

By default, a person approves every report. You can write a policy that approves routine ones, with a daily maximum and a stop switch: [approval policies](../../servers/reporter/docs/AUTONOMY.md). A report with an unknown value, or with work that only a policy approved, always waits for a person. With `REPORTER_POLICY_SAVES=enabled`, the Reporter employee keeps an approved one without a pause in the chat. Publishing, sending, certificates and investment decisions always stay with people.

## What it knows how to do

Its instruction holds what always applies, in about 1,500 bytes. The steps are three skills, and one is read only when a question needs it:

| Skill | For |
| --- | --- |
| `report-source-review` | Whose reviewed work there is, what it states, and what is open |
| `report-drafting` | The summary and the highlights, also for another audience or a shorter version |
| `report-review-preparation` | Submitting the report to its owner, and what happens next |

They are in [`app/skills`](app/skills), with a version and a hash for each. See [how skills work](../../sdk/employee/docs/SKILLS.md).

## Review and retained context

`ReporterRuntime.open` embeds the installed employee runtime with an operator-owned context catalog and current source-authority callbacks. The service does this for you. `agents-cli run` starts the plain agent, which forgets everything when it stops. Verified backend work can enter private review context. Raw model output cannot promote itself to shared knowledge.

Human inspection, change requests, rejection and approval use the separate [review API/CLI](../../servers/reporter/docs/INTEGRATION.md). Installed qualification precedes approval and recording. A report in the private place is not published, and nothing in it is certified. Reviewer enrollment is operator-attested, not automated license verification.

See [architecture](docs/ARCHITECTURE.md), [integration](docs/INTEGRATION.md), [local testing](docs/LOCAL_TESTING.md) and [deployment](docs/DEPLOYMENT.md).
