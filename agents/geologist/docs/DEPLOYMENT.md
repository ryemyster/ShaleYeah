# Running and deploying Geologist

Geowiz HTTP requires configured identity/scopes and a dedicated credential.
Follow [backend access setup](../../../servers/geowiz/docs/HTTP_ACCESS.md), then
point `GEOWIZ_MCP_ACCESS_TOKEN_FILE` at that launcher's private credential file.
The installed [Python MCP client](../../../sdk/python/README.md) handles the
connection; model-provider keys cannot substitute for tool authority.

Geologist is a Python ADK employee that calls a separate Geowiz-compatible MCP
(Model Context Protocol) tool server. Its current mode is **Stand-alone Agent
with Progressive Disclosure (Skills)**. Local checks are verified; durable
employee operation and cloud deployment need the evidence described below.

The backend's [initial LAS review](../../../servers/geowiz/docs/LAS_REVIEW.md)
preserves measured inputs when optional annotation is unavailable. The
configured employee pair still requires its selected provider binding and
separate source grants. A successful local input review does not grant
persistence authority or qualify field interpretation.

## Start locally

Follow the ordered [portable execution guide](../../../docs/deployment-support.md#run-the-current-reference-locally):
build/start Geowiz separately, install the locked employee dependencies, inspect
the project and then configure model credentials for a live task.

Run from `agents/geologist`:

```bash
uv sync --frozen --extra eval
uv run --frozen pytest -q
uv run --frozen python -c 'from app.agent import app, root_agent; print(app.name, root_agent.name)'
agents-cli info
```

These checks verify package/import/project shape, not geological correctness.
The manifest currently reports deployment target `none` and in-memory sessions.

With a private development Geowiz at port 3001 and the chosen model credentials
resolved from the private [model profile](../../../docs/model-providers.md):

```bash
GEOLOGIST_MODEL_CONFIG_FILE=/absolute/private/models.json \
GEOWIZ_MCP_URL=http://127.0.0.1:3001/mcp \
  GEOWIZ_MCP_ACCESS_TOKEN_FILE="$HOME/.config/shaleyeah/geowiz/credential" agents-cli run \
  "Use assess_geowiz_quality on sample.las"
```

The file is read by Geowiz, from the sources that its private configuration names. No real provider is
qualified yet. Complete [private source setup](../../../servers/geowiz/docs/DATA_SOURCES.md)
before file-based tool calls; the backend enforces source grants independently.

## Configuration and ports

| Setting | Current value / purpose |
| --- | --- |
| `GEOWIZ_MCP_URL` | Defaults to `http://127.0.0.1:3001/mcp`; HTTPS for remote compatible endpoints |
| `GEOWIZ_MCP_ACCESS_TOKEN_FILE` | Required private dedicated credential reference; the server's policy supplies scopes |
| `GEOLOGIST_CREDENTIAL_CONFIG_FILE` / `GEOWIZ_MCP_ACCESS_TOKEN_REF` | Optional [credential resolver](../../../docs/credentials.md) and bearer reference; the reference replaces the token file |
| Transport limits | `GEOWIZ_MCP_TIMEOUT_SECONDS=30`, `GEOWIZ_MCP_REQUEST_TIMEOUT_SECONDS=10`, `GEOWIZ_MCP_PREFLIGHT_ATTEMPTS=2`; see [client bounds](../../../sdk/python/README.md) |
| `GEOLOGIST_MODEL_CONFIG_FILE` | Required for model execution; owned private production profiles and optional separate judge; version 0.2.0 also needs a [model qualification](../../../docs/model-providers.md#prove-the-model-before-you-use-it) |
| Geowiz synthesis profile | Same file and owner; version 0.1.0 also needs the same provider; set it for Geowiz as `GEOWIZ_MODEL_CONFIG_FILE` |
| Employee port | Set by `bind` in the [service settings](../../../sdk/employee/docs/SERVICE.md); `agents-cli run` manages its own local server |
| `GEOLOGIST_SERVICE_CONFIG_FILE` | Private settings for `python -m app.service` |
| `GEOLOGIST_TOOLS_CONFIG_FILE` | Optional private [list of attached MCP servers](../../../sdk/employee/docs/TOOLS.md) for the service |
| `GEOLOGIST_MEMORY_CONFIG_FILE` | Optional private [memory settings](../../../sdk/employee/docs/MEMORY.md) for the service; back up its folder |
| `GEOLOGIST_POLICY_SAVES` | Off; `enabled` lets findings that the owner's [policy](../../../servers/geowiz/docs/AUTONOMY.md) approved be saved without a pause in the chat |
| Optional playground | `agents-cli playground --host 127.0.0.1 --port 8000` explicitly binds a development UI |

Resolve real credentials outside commands, prompts, logs and saved context.
The reference [provider contract](../../../docs/model-providers.md) is implemented; selecting ADK or a
host does not certify BYO providers or another employee runtime.

## State and human review

The CLI development session remains in memory. Embed the
[retained working-context runtime](WORKING_CONTEXT.md) for native ADK/SQLite
restart, bounded current context and scoped export/deletion. Supply authenticated
principal/source callbacks and an owned persistent directory. The runtime
rejects a second native writer; replication is unqualified. Revision-bound
human review and protected continuation use the
[Geowiz review adapter](../../../servers/geowiz/docs/HUMAN_REVIEW.md).

The agent may prepare analysis for review. Saving a finding goes through ADK
confirmation; the executing backend must also enforce identity, source access
and the reviewed revision before consequential use. A direct MCP call is not
protected by that UI confirmation. Professional geological approval stays with
the human; unsupported inputs/results must be surfaced.

The backend saves approved finding bodies, decisions, checkpoints and outcomes
transactionally in the separately configured private `review.sqlite`. Retain its
current state and source audit; expired bodies require operator cleanup. Replacing
it with an old backup is unsupported because consumed grants must not return.
See the [state/recovery requirements](../../../docs/deployment-support.md#durable-state-recovery-and-resource-qualification)
for persistent volumes, export/restore, stale approval and access tests.

## Containers, scaling and hosted targets

The [support matrix](../../../docs/deployment-support.md#support-matrix) is the
source of current qualification. The [reference package/container guide](../../../docs/reference-packages.md)
supplies the independently built wheel, packaged scorecard/baseline and separate
Python image, with actor-specific mounts and required fixture receipts. Hosted
deployment is separate. VM, Fly.io, Cloud Run, GKE and Agent Runtime are optional,
untested targets until their own receipts pass.

Scaling needs verified shared state and review/audit behavior. Do not infer stateless operation or replica safety from a separate
tool process. Geologist requires no warehouse, vector database or coordinator.

## Verification before changing support

Record exact packages/locks/models, image digests, identity/source policy and
commands. Prove independent install, a reviewed task, failure/deferral,
restart/change-of-input, export/restore and composition with a compatible
external tool. Configured evaluations and professional acceptance are separate
from package shape checks. The [MVP delivery plan](../../../docs/mvp-release-plan.md)
names the implementation and release gates.

Frozen evaluation reports run locally through `app.eval_adapter`; see
[local grading](LOCAL_TESTING.md#run-adk-evals). Install runtime dependencies with
`uv sync --locked --no-dev` for the deployed employee. Google's heavier local
evaluation tooling is in the development group. Supply authenticated host
evidence and an explicit independent private judge for real scoring. Reports
do not persist context or grant approval. Deploy the
[trusted qualification verifier](../../../evaluations/docs/qualification.md)
with private frozen evidence and approved policy before enabling protected saves.
Set its deployed code SHA explicitly and renew qualification/review on changes;
CI's offline qualification does not prove a live deployment.

## Private event export

Install the MCP client, contracts and evaluations wheels, in the versions that `pyproject.toml` names, with the agent wheel.
Set optional `GEOLOGIST_EVENT_CONFIG_FILE` to the owned private settings file
matching the approved assignment and backend binding. Keep separate producer
logs, protected parent directories and operator retention.
[Event setup](../../../docs/employee-events.md#configure-private-local-files)
explains required/optional sink behavior and uncertain effects. Logging a review
attestation does not supply reviewer authentication or a persistence grant.

The container starts the service. Without its settings it names the missing one and stops.

The extracted employee also installs the declared shared employee-helper wheel.
The helper contains neutral context/provider/native/review adapters; the
Geologist package retains its persona and domain tool mappings.
