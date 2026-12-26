# Legal Analyst

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.

Legatus Juridicus prepares a cited requirement/exception memo for a human legal reviewer. It reads the actual supplied provisions, compares declared jurisdiction and effective-date scope, and proposes issues through the independent [Legal MCP backend](../../servers/legal/README.md).

The selected mode is **Stand-alone Agent with Progressive Disclosure (Skills)**. The employee loads source detail when needed and uses its own scoped working context. An enrolled legal reviewer reviews exact source, memo, context and evaluation revisions before a private advisory record can be saved, unless the owner lets a [policy](#let-a-policy-approve-routine-memos) approve routine ones.

## Inputs and output

The backend accepts three exact JSON exports: matter/questions, a corpus of versioned documents and provisions, and a coverage checklist with declared source conflicts. Contract text, primary law, guidance and counsel notes remain distinguishable. [Federal regulations](../../servers/legal/docs/PUBLIC_DATA.md) can come in a file of their own. See the [input contract](../../servers/legal/docs/INPUTS.md).

The employee answers in plain language, and says which input is missing instead of filling it in. Only an evaluation asks for the work as JSON. The memo preserves exact citations, declared applicability, missing questions and sources, exceptions and conflicts. What applies is the operator's statement, and a correct quote does not prove that an interpretation follows from it.

## Run and check

From this directory:

```sh
uv sync --locked
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
agents-cli info
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/legal.json --code-revision FULL_TESTED_COMMIT_SHA
```

Replace the revision placeholder with the actual tested commit. Fixture tests need no provider key. The frozen decision is technical qualification, with professional acceptance explicitly false. See [evaluation](docs/EVALUATIONS.md).

### Choose your model

Set `LEGAL_ANALYST_MODEL_CONFIG_FILE` to a private file that selects the provider, the model and its limits. Seven provider families work, among them your own gateway or a local server (`openai-compatible`). Start from the [example](../../docs/model-providers.md) and set `owner.employeeId` to this employee's ID. Another model needs only another file.

A 0.2.0 file also needs a passed qualification for `eval.legal-analyst`. Without it the employee does not start: follow the [three steps](../../docs/model-providers.md) from `agents/legal-analyst`. The tests run this role's cases on all seven families with made-up answers. That proves the connection and the limits, not that a real model is good at the work.

### Manage your keys

The model's key and the key for the tools are separate. Without a credential configuration, each one is a private file with mode `0600`, outside the checkout. To use Vault, a keychain or a cloud identity:

| Setting | Meaning |
| --- | --- |
| `LEGAL_ANALYST_CREDENTIAL_CONFIG_FILE` | Private settings of the [credential resolver](../../docs/credentials.md) |
| `LEGAL_MCP_ACCESS_TOKEN_REF` | A reference for the Legal bearer. It replaces `LEGAL_MCP_ACCESS_TOKEN_FILE` |

A key that you replace is used without a restart, once the resolver's cache time has passed. An incomplete or contradictory setup stops the start.

## Talk to it

Start it as a service, and reach it from any MCP chat client or over HTTP. It keeps the conversation, survives a restart and shows review requests. It cannot approve or save.

1. Start Legal over [HTTP](../../servers/legal/docs/DEPLOYMENT.md) for one task.
2. Copy the files in [`examples`](examples) to a private folder (`chmod 600`) and fill in the paths, the people and the task. The [service guide](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine) explains each setting. In `events.json`, `runId`, `traceId`, `scope` and `taskRevision` must equal those in the configuration of Legal, which refuses calls without them.
3. In `tasks.json`, list every source of the task under `inputs`, as in the `task` of Legal. The employee gets them before its first answer. If one is refused, the answer is `blocked` with `missing_input`, and no model is asked.
4. Start it:

   ```sh
   LEGAL_ANALYST_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   LEGAL_ANALYST_MODEL_CONFIG_FILE=/absolute/private/models.json \
   LEGAL_ANALYST_EVENT_CONFIG_FILE=/absolute/private/events.json \
   LEGAL_MCP_URL=http://127.0.0.1:3006/mcp \
   LEGAL_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token \
   uv run --locked python -m app.service
   ```

One service with one event file serves the one task that the file names. Run another for another task.

**If an answer is `blocked`,** three limits in `context-policy.json` are the usual reasons:

| Code | Setting |
| --- | --- |
| `context_limit` | `budget.maxTokens`. For a model without a token counter, such as `openai-compatible`, [each byte counts as one token](../../docs/model-providers.md), so the example allows 96,000. `maxInputChars` of the model has to allow it too |
| `invalid_configuration` | `reservedTokens` must be at least the `maxOutputTokens` of your model |
| `stale_evidence` | `maxSourceAgeSeconds` must cover your oldest source |

A host with its own identity and policy services opens `LegalAnalystRuntime` with its own `ContextCatalog` instead. See [integration](docs/INTEGRATION.md).

### Give it more tools

You can attach MCP servers that you already run, for example one with your list of matters, and use their tools next to those of Legal. Write the private file described in [attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set `LEGAL_ANALYST_TOOLS_CONFIG_FILE` to it when you start the service. Later changes to the file need no restart.

Attached tools can only read. The Legal Analyst names the server as the origin of what it returns. It never uses it as a source to cite, an effective date or a statement that a source applies, or in place of Legal's memo. To use such data as evidence, [add it to the task as a source](../../servers/legal/docs/INPUTS.md#name-the-three-files).

### Let it remember approved memos

It is off until you set it up, and a person decides what is kept. That person is the **enrolled legal reviewer**: a reviewer in the review configuration of Legal and in `reviewerIds` of the memory settings.

Start from [`examples/memory.json`](examples/memory.json), set `LEGAL_ANALYST_MEMORY_CONFIG_FILE` for the service, and follow [memory](../../sdk/employee/docs/MEMORY.md). Where that guide uses Geowiz's review command, use the one of Legal, with `LEGAL_CONFIG_FILE` set:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/packet.json
```

A remembered memo helps with a question in a later task of the same asset. It never replaces the matter, the documents or the checklist of the current task, and the reviewer sees which ones were used.

### Let it learn from corrections

A correction that your legal reviewer gave on two tasks can become a lesson. The Legal Analyst only proposes it. The legal reviewer reads the proposal, changes or approves it, and can withdraw it later. See [learning](../../sdk/employee/docs/LEARNING.md), with the settings file of the memory.

A lesson is advice about how to work, such as "Name the first day of effect of each provision". It cannot give authority, say what the law is, change what applies, or replace a source.

### See how it does

[Scorecards](../../evaluations/docs/scorecards.md) count approvals, rework, review time and cost of real decisions, for each model and skill version. Take the decisions from Legal, and the runs from the service:

```sh
node examples/review.mjs outcomes /absolute/private/reviews.json
```

`show` prints the scorecard, `alerts` lists the versions that got worse or left their limits, and `gate` answers whether the evidence supports a version.

Start from [`examples/scorecard-policy.json`](examples/scorecard-policy.json). Its numbers show the format. **Your legal reviewer has to choose them.** There is no baseline yet: it takes the first 20 real decisions, starting with the [trial](docs/TRIAL.md). Until then the gate answers `insufficient_evidence`, which is never a pass.

### Let a policy approve routine memos

By default, a person approves every memo. You can write a policy that approves routine ones, with a daily maximum and a stop switch: [approval policies](../../servers/legal/docs/AUTONOMY.md). A memo that asks the reviewer something always waits for a person. With `LEGAL_ANALYST_POLICY_SAVES=enabled`, the Legal Analyst records an approved one without a pause in the chat. Legal clearance, signing, filing, waiving, settling and approving a contract always stay with people.

## What it knows how to do

Its instruction holds what always applies, in about 1,300 bytes. The steps are three skills, and one is read only when a question needs it:

| Skill | For |
| --- | --- |
| `provision-review` | What a clause, law or regulation says, and whether it applies to the matter |
| `matter-coverage-review` | All questions of a matter: what is answered, open or in conflict |
| `legal-review-preparation` | Writing a memo and submitting it to the legal reviewer |

They are in [`app/skills`](app/skills), with a version and a hash for each. See [how skills work](../../sdk/employee/docs/SKILLS.md).

## Review and retained context

`LegalAnalystRuntime.open` embeds the installed native employee runtime with an operator-owned context catalog and current source-authority callbacks. The service does this for you. `agents-cli run` starts the plain agent, which forgets everything when it stops. Verified backend work can be retained for review; raw model output cannot promote itself into shared knowledge.

Human inspect/change/reject/approve operations use the separate [review API/CLI](../../servers/legal/docs/INTEGRATION.md). Installed qualification is required before approval and recording. Model prose and native confirmation cannot grant legal clearance, contract/redline approval, signatures, filings, waivers, settlements or capital authority. Reviewer enrollment is operator-attested authority, not automated professional-license verification.

See [architecture](docs/ARCHITECTURE.md), [integration](docs/INTEGRATION.md), [local testing](docs/LOCAL_TESTING.md) and [deployment](docs/DEPLOYMENT.md).
