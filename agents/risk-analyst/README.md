# Risk Analyst

See the [proposed topology, sequence and state flow](docs/PROPOSED_WORKFLOW.md)
for data handoffs, human review, judge responsibilities and eval placements.
Gaius Probabilis Assessor prepares a source-linked appraisal of declared downside scenarios for a human risk owner. The employee reads a risk register, operator risk policy and complete joint scenarios through the independent [Risk Analysis backend](../../servers/risk-analysis/README.md).

The selected mode is **Stand-alone Agent with Progressive Disclosure (Skills)**. It loads exact evidence when needed, retains its own scoped working context and calls bounded tools. An enrolled human reviews the exact inputs and work before a private record can be saved.

## Inputs and output
The backend accepts three normalized JSON exports: a register with specialist references and severity rationale, a policy defining coverage and limits, and complete joint states with integer probability weights and residual losses. Currency, horizon and dependence are explicit.

The employee returns exactly `{"work": ..., "risk": ...}`, copied from the current successful draft. Missing inputs produce an explicit JSON deferral. Expected loss, weighted-CDF loss quantiles, tail probability, indicator correlations, policy blockers and limitations remain visible. These are conditional calculations from declared assumptions; they do not establish field probabilities or professional risk acceptance.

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

### Run it
`RISK_ANALYSIS_MCP_URL` is the address of the backend. Remote endpoints use HTTPS; loopback HTTP must be explicitly allowed by the installed client.

```sh
agents-cli run "Read task.risk revision r1, appraise joint.fixture and prepare exact human risk review"
```
This requires an authorized backend task and matching source/configuration revisions. It can contact the selected paid model. No provider credential is needed for the fixture checks above.

## Review and context
`RiskAnalystRuntime.open` embeds the installed native runtime with an operator-owned context catalog and current source-authority callbacks. The simple CLI app uses its host's session lifecycle; durable restart guarantees require the retained runtime. The native integration fixture exercises that path.

Human inspect/change/reject/approve operations use the backend's separate [review API and CLI](../../servers/risk-analysis/docs/INTEGRATION.md). Installed qualification is required before approval and recording. Native confirmation and model prose cannot waive risk policy, accept residual risk, commit capital or certify compliance. Changed or revoked sources require fresh calculation and review.

See [architecture](docs/ARCHITECTURE.md), [integration](docs/INTEGRATION.md), [evaluation](docs/EVALUATIONS.md), [local testing](docs/LOCAL_TESTING.md) and [deployment](docs/DEPLOYMENT.md).
