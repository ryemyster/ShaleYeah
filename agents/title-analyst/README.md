# Title Analyst

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

Titulus Verificatus prepares an instrument-cited ownership and exception packet for a human title/land reviewer. It reads supplied instruments, keeps interest kinds and depth intervals separate, requests exact calculations, and proposes observations through the independent [Title MCP backend](../../servers/title/README.md).

The selected mode is **Stand-alone Agent with Progressive Disclosure (Skills)**. One specialist loads source detail on demand and keeps its own scoped working context. An enrolled title reviewer reviews the exact packet and qualification evidence before it can be recorded privately, unless the owner lets a [policy](#let-a-policy-approve-routine-packets) approve routine ones.

## Inputs and output

The backend accepts three exact JSON exports: examination scope, an instrument corpus, and a declared calculation/coverage policy. Opening holdings, normalized terms, record order and source validity are operator-attested assumptions. A [table of published owners](../../servers/title/docs/PUBLIC_DATA.md) can stand beside them. It proves no share. See the [input contract](../../servers/title/docs/INPUTS.md).

The employee answers in plain language, and says which input is missing instead of filling it in. Only an evaluation asks for the work as JSON. The packet preserves exact shares, original-text citations, missing records, questions and conflicts. A correct quote does not establish that an interpretation follows from it.

## Run and check

From this directory:

```sh
uv sync --locked
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
agents-cli info
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/title.json --code-revision FULL_TESTED_COMMIT_SHA
```

Use the actual tested commit for the revision placeholder. Fixtures require no provider key. Full HTTP tests need a host that permits a loopback listener. A technical pass keeps professional acceptance and promotion false. See [evaluation](docs/EVALUATIONS.md).

### Choose your model

Set `TITLE_ANALYST_MODEL_CONFIG_FILE` to a private file that selects the provider, the model and its limits. Seven provider families work, among them your own gateway or a local server (`openai-compatible`). Start from the [example](../../docs/model-providers.md) and set `owner.employeeId` to this employee's ID. Another model needs only another file.

A 0.2.0 file also needs a passed qualification for `eval.title-analyst`. Without it the employee does not start: follow the [three steps](../../docs/model-providers.md) from `agents/title-analyst`. The tests run this role's cases on all seven families with made-up answers. That proves the connection and the limits, not that a real model is good at the work.

### Manage your keys

The model's key and the key for the tools are separate. Without a credential configuration, each one is a private file with mode `0600`, outside the checkout. To use Vault, a keychain or a cloud identity:

| Setting | Meaning |
| --- | --- |
| `TITLE_ANALYST_CREDENTIAL_CONFIG_FILE` | Private settings of the [credential resolver](../../docs/credentials.md) |
| `TITLE_MCP_ACCESS_TOKEN_REF` | A reference for the Title bearer. It replaces `TITLE_MCP_ACCESS_TOKEN_FILE` |

A key that you replace is used without a restart, once the resolver's cache time has passed. An incomplete or contradictory setup stops the start.

## Talk to it

Start it as a service, and reach it from any MCP chat client or over HTTP. It keeps the conversation, survives a restart and shows review requests. It cannot approve or save.

1. Start Title over [HTTP](../../servers/title/docs/DEPLOYMENT.md) for one task.
2. Copy the files in [`examples`](examples) to a private folder (`chmod 600`) and fill in the paths, the people and the task. The [service guide](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine) explains each setting. In `events.json`, `runId`, `traceId`, `scope` and `taskRevision` must equal those in the configuration of Title, which refuses calls without them.
3. In `tasks.json`, list every source of the task under `inputs`, as in the `task` of Title. The employee gets them before its first answer. If one is refused, the answer is `blocked` with `missing_input`, and no model is asked.
4. Start it:

   ```sh
   TITLE_ANALYST_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   TITLE_ANALYST_MODEL_CONFIG_FILE=/absolute/private/models.json \
   TITLE_ANALYST_EVENT_CONFIG_FILE=/absolute/private/events.json \
   TITLE_MCP_URL=http://127.0.0.1:3010/mcp \
   TITLE_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token \
   uv run --locked python -m app.service
   ```

One service with one event file serves the one task that the file names. Run another for another task.

**If an answer is `blocked`,** three limits in `context-policy.json` are the usual reasons:

| Code | Setting |
| --- | --- |
| `context_limit` | `budget.maxTokens`. For a model without a token counter, such as `openai-compatible`, [each byte counts as one token](../../docs/model-providers.md), so the example allows 96,000. `maxInputChars` of the model has to allow it too |
| `invalid_configuration` | `reservedTokens` must be at least the `maxOutputTokens` of your model |
| `stale_evidence` | `maxSourceAgeSeconds` must cover your oldest source |

A host with its own identity and policy services opens `TitleAnalystRuntime` with its own `ContextCatalog` instead. See [integration](docs/INTEGRATION.md).

### Give it more tools

You can attach MCP servers that you already run, for example one that searches your recording index, and use their tools next to those of Title. Write the private file described in [attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set `TITLE_ANALYST_TOOLS_CONFIG_FILE` to it when you start the service. Later changes to the file need no restart.

Attached tools can only read. The Title Analyst names the server as the origin of what it returns. It never uses it as an instrument, a share, a burden or a party, to close a gap in the chain, or in place of Title's packet. To use such data as evidence, [add it to the task as a source](../../servers/title/docs/INPUTS.md#name-the-three-files).

### Let it remember approved packets

It is off until you set it up, and a person decides what is kept. That person is the **enrolled title reviewer**: a reviewer in the review configuration of Title and in `reviewerIds` of the memory settings.

Start from [`examples/memory.json`](examples/memory.json), set `TITLE_ANALYST_MEMORY_CONFIG_FILE` for the service, and follow [memory](../../sdk/employee/docs/MEMORY.md). Where that guide uses Geowiz's review command, use the one of Title, with `TITLE_CONFIG_FILE` set:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/packet.json
```

A remembered packet helps with a question in a later task of the same asset. It never replaces the instruments, the opening shares or the policy of the current task, and the reviewer sees which ones were used.

### Let it learn from corrections

A correction that your title reviewer gave on two tasks can become a lesson. The Title Analyst only proposes it. The title reviewer reads the proposal, changes or approves it, and can withdraw it later. See [learning](../../sdk/employee/docs/LEARNING.md), with the settings file of the memory.

A lesson is advice about how to work, such as "Quote the words that state the basis of each share". It cannot give authority, change a share, or replace an instrument or a source.

### See how it does

[Scorecards](../../evaluations/docs/scorecards.md) count approvals, rework, review time and cost of real decisions, for each model and skill version. Take the decisions from Title, and the runs from the service:

```sh
node examples/review.mjs outcomes /absolute/private/reviews.json
```

`show` prints the scorecard, `alerts` lists the versions that got worse or left their limits, and `gate` answers whether the evidence supports a version.

Start from [`examples/scorecard-policy.json`](examples/scorecard-policy.json). Its numbers show the format. **Your title reviewer has to choose them.** There is no baseline yet: it takes the first 20 real decisions, starting with the [trial](docs/TRIAL.md). Until then the gate answers `insufficient_evidence`, which is never a pass.

### Let a policy approve routine packets

By default, a person approves every packet. You can write a policy that approves routine ones, with a daily maximum and a stop switch: [approval policies](../../servers/title/docs/AUTONOMY.md). A packet that asks the reviewer something always waits for a person. With `TITLE_ANALYST_POLICY_SAVES=enabled`, the Title Analyst records an approved one without a pause in the chat. Clearing a title, a legal opinion, filing, transferring and accepting a lease always stay with people.

## What it knows how to do

Its instruction holds what always applies, in about 1,500 bytes. The steps are three skills, and one is read only when a question needs it:

| Skill | For |
| --- | --- |
| `ownership-review` | Who holds what, by interest and depth, net revenue interest, burdens and lease terms |
| `instrument-chain-review` | The instruments and their order, their words, exceptions, public records, and why an input is blocked |
| `title-review-preparation` | Writing a packet and submitting it to the title reviewer |

They are in [`app/skills`](app/skills), with a version and a hash for each. See [how skills work](../../sdk/employee/docs/SKILLS.md).

## Review and retained context

`TitleAnalystRuntime.open` embeds the installed employee runtime with an operator-owned context catalog and current source-authority callbacks. The service does this for you. `agents-cli run` starts the plain agent, which forgets everything when it stops. Verified backend work can enter private review context. Raw model output cannot promote itself to shared knowledge.

Human inspection, change requests, rejection and approval use the separate [review API/CLI](../../servers/title/docs/INTEGRATION.md). Installed qualification precedes approval and recording. Private recording grants no title clearance, marketability certification, legal opinion, curative execution, instrument filing, external transfer, lease acceptance or capital authority. Reviewer enrollment is operator-attested, not automated license verification.

See [architecture](docs/ARCHITECTURE.md), [integration](docs/INTEGRATION.md), [local testing](docs/LOCAL_TESTING.md) and [deployment](docs/DEPLOYMENT.md).
