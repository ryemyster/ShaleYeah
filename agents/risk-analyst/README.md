# Risk Analyst

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.
Gaius Probabilis Assessor prepares a source-linked appraisal of declared downside scenarios for a human risk owner. The employee reads a risk register, operator risk policy and complete joint scenarios through the independent [Risk Analysis backend](../../servers/risk-analysis/README.md).

The selected mode is **Stand-alone Agent with Progressive Disclosure (Skills)**. It loads exact evidence when needed, retains its own scoped working context and calls bounded tools. An enrolled risk owner reviews the exact inputs and work before a private record can be saved, unless the owner lets a [policy](#let-a-policy-approve-routine-appraisals) approve routine ones.

## Inputs and output
The backend accepts three normalized JSON exports: a register with specialist references and severity rationale, a policy defining coverage and limits, and complete joint states with integer probability weights and residual losses. Currency, horizon and dependence are explicit. [Tables of past events](../../servers/risk-analysis/docs/PUBLIC_DATA.md), such as recorded earthquakes near the asset, can support the register.

The employee answers in plain language, and says which input is missing instead of filling it in. Only an evaluation asks for the work as JSON. Expected loss, weighted-CDF loss quantiles, tail probability, indicator correlations, policy blockers and limitations remain visible. These are conditional calculations from declared assumptions; they do not establish field probabilities or professional risk acceptance.

## Run and check
From this directory:
```sh
uv sync --locked
uv run --locked ruff check app tests
uv run --locked pytest -q --cov=app --cov-fail-under=90
agents-cli info
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/risk.json --code-revision FULL_TESTED_COMMIT_SHA
```
The last command writes a frozen technical decision, not human sign-off. Replace the revision placeholder with the actual tested commit. Tests use offline provider fixtures; the compatible external-tool test starts a loopback listener.

### Choose your model
Set `RISK_ANALYST_MODEL_CONFIG_FILE` to a private file that selects the provider, the model and its limits. Seven provider families work, among them your own gateway or a local server (`openai-compatible`). Start from the [example](../../docs/model-providers.md) and set `owner.employeeId` to this employee's ID. Another model needs only another file.

A 0.2.0 file also needs a passed qualification for `eval.risk-analyst`. Without it the employee does not start: follow the [three steps](../../docs/model-providers.md) from `agents/risk-analyst`. The tests run this role's cases on all seven families with made-up answers. That proves the connection and the limits, not that a real model is good at the work.

### Manage your keys
The model's key and the key for the tools are separate. Without a credential configuration, each one is a private file with mode `0600`, outside the checkout. To use Vault, a keychain or a cloud identity:

| Setting | Meaning |
| --- | --- |
| `RISK_ANALYST_CREDENTIAL_CONFIG_FILE` | Private settings of the [credential resolver](../../docs/credentials.md) |
| `RISK_ANALYSIS_MCP_ACCESS_TOKEN_REF` | A reference for the Risk Analysis bearer. It replaces `RISK_ANALYSIS_MCP_ACCESS_TOKEN_FILE` |

A key that you replace is used without a restart, once the resolver's cache time has passed. An incomplete or contradictory setup stops the start.

## Talk to it
Start it as a service, and reach it from any MCP chat client or over HTTP. It keeps the conversation, survives a restart and shows review requests. It cannot approve or save.

1. Start Risk Analysis over [HTTP](../../servers/risk-analysis/docs/DEPLOYMENT.md) for one task.
2. Copy the files in [`examples`](examples) to a private folder (`chmod 600`) and fill in the paths, the people and the task. The [service guide](../../sdk/employee/docs/SERVICE.md#run-it-on-your-own-machine) explains each setting. In `events.json`, `runId`, `traceId`, `scope` and `taskRevision` must equal those in the configuration of Risk Analysis, which refuses calls without them.
3. In `tasks.json`, list every source of the task under `inputs`, as in the `task` of Risk Analysis. The employee gets them before its first answer. If one is refused, the answer is `blocked` with `missing_input`, and no model is asked.
4. Start it:

   ```sh
   RISK_ANALYST_SERVICE_CONFIG_FILE=/absolute/private/service.json \
   RISK_ANALYST_MODEL_CONFIG_FILE=/absolute/private/models.json \
   RISK_ANALYST_EVENT_CONFIG_FILE=/absolute/private/events.json \
   RISK_ANALYSIS_MCP_URL=http://127.0.0.1:3005/mcp \
   RISK_ANALYSIS_MCP_ACCESS_TOKEN_FILE=/absolute/private/tool-token \
   uv run --locked python -m app.service
   ```

One service with one event file serves the one task that the file names. Run another for another task.

**If an answer is `blocked`,** three limits in `context-policy.json` are the usual reasons:

| Code | Setting |
| --- | --- |
| `context_limit` | `budget.maxTokens`. For a model without a token counter, such as `openai-compatible`, [each byte counts as one token](../../docs/model-providers.md), so the example allows 96,000. `maxInputChars` of the model has to allow it too |
| `invalid_configuration` | `reservedTokens` must be at least the `maxOutputTokens` of your model |
| `stale_evidence` | `maxSourceAgeSeconds` must cover your oldest source |

A host with its own identity and policy services opens `RiskAnalystRuntime` with its own `ContextCatalog` instead. See [integration](docs/INTEGRATION.md).

### Give it more tools
You can attach MCP servers that you already run, for example one with your incident log, and use their tools next to those of Risk Analysis. Write the private file described in [attach your own MCP servers](../../sdk/employee/docs/TOOLS.md) and set `RISK_ANALYST_TOOLS_CONFIG_FILE` to it when you start the service. Later changes to the file need no restart.

Attached tools can only read. The Risk Analyst names the server as the origin of what it returns. It never uses it as a probability, loss, severity, limit or mitigation status, or in place of Risk Analysis's appraisal. To use such data as evidence, [export it as a source](../../servers/risk-analysis/docs/INPUTS.md#past-events) of the task.

### Let it remember approved appraisals
It is off until you set it up, and a person decides what is kept. That person is the **enrolled risk owner**: a reviewer in the review configuration of Risk Analysis and in `reviewerIds` of the memory settings.

Start from [`examples/memory.json`](examples/memory.json), set `RISK_ANALYST_MEMORY_CONFIG_FILE` for the service, and follow [memory](../../sdk/employee/docs/MEMORY.md). Where that guide uses Geowiz's review command, use the one of Risk Analysis, with `RISK_ANALYSIS_CONFIG_FILE` set:

```sh
node examples/review.mjs inspect REVIEW_ID /absolute/private/packet.json
```

A remembered appraisal helps with a question in a later task of the same asset. It never replaces the register, policy or scenarios of the current task, and the reviewer sees which ones were used.

### Let it learn from corrections
A correction that your risk owner gave on two tasks can become a lesson. The Risk Analyst only proposes it. The risk owner reads the proposal, changes or approves it, and can withdraw it later. See [learning](../../sdk/employee/docs/LEARNING.md), with the settings file of the memory.

A lesson is advice about how to work, such as "Name the owner of each severe risk". It cannot give authority, change a number or a limit, or replace a source.

### See how it does
[Scorecards](../../evaluations/docs/scorecards.md) count approvals, rework, review time and cost of real decisions, for each model and skill version. Take the decisions from Risk Analysis, and the runs from the service:

```sh
node examples/review.mjs outcomes /absolute/private/reviews.json
```

`show` prints the scorecard, `alerts` lists the versions that got worse or left their limits, and `gate` answers whether the evidence supports a version.

Start from [`examples/scorecard-policy.json`](examples/scorecard-policy.json). Its numbers show the format. **Your risk owner has to choose them.** There is no baseline yet: it takes the first 20 real decisions, starting with the [trial](docs/TRIAL.md). Until then the gate answers `insufficient_evidence`, which is never a pass.

### Let a policy approve routine appraisals
By default, a person approves every appraisal. You can write a policy that approves routine ones, with your own limits, a daily maximum and a stop switch: [approval policies](../../servers/risk-analysis/docs/AUTONOMY.md). With `RISK_ANALYST_POLICY_SAVES=enabled`, the Risk Analyst records such an appraisal without a pause in the chat. Accepting a residual risk, changing the risk policy and committing capital always stay with people.

## What it knows how to do
Its instruction holds what always applies, in about 1,200 bytes. The steps are three skills, and one is read only when a question needs it:

| Skill | For |
| --- | --- |
| `risk-register-review` | The biggest risks, what supports them, their mitigation, past events, and why an input is blocked |
| `loss-scenario-review` | Expected loss, quantiles, limits of the policy, stress cases, and which risks occur together |
| `risk-review-preparation` | Drafting an appraisal and submitting it to the risk owner |

They are in [`app/skills`](app/skills), with a version and a hash for each. See [how skills work](../../sdk/employee/docs/SKILLS.md).

## Review and context
`RiskAnalystRuntime.open` embeds the installed native runtime with an operator-owned context catalog and current source-authority callbacks. The service does this for you. `agents-cli run` starts the plain agent, which forgets everything when it stops.

Human inspect/change/reject/approve operations use the backend's separate [review API and CLI](../../servers/risk-analysis/docs/INTEGRATION.md). Installed qualification is required before approval and recording. Native confirmation and model prose cannot waive risk policy, accept residual risk, commit capital or certify compliance. Changed or revoked sources require fresh calculation and review.

See [architecture](docs/ARCHITECTURE.md), [integration](docs/INTEGRATION.md), [evaluation](docs/EVALUATIONS.md), [local testing](docs/LOCAL_TESTING.md) and [deployment](docs/DEPLOYMENT.md).
