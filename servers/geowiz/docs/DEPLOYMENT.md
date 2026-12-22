# Running and deploying Geowiz

Geowiz is a TypeScript MCP (Model Context Protocol) tool server. It runs separately
from the Python Geologist employee. Follow the [portable execution guide](../../../docs/deployment-support.md)
for current evidence and the ordered pair setup.

## Build and start in the checkout

From the repository root:

```bash
pnpm install --frozen-lockfile
pnpm --dir contracts build
pnpm --dir connectors build
pnpm --dir sdk build
pnpm --dir servers/geowiz build
```

Then complete [private HTTP access setup](HTTP_ACCESS.md). Its configured local
launcher supplies a dedicated credential, scoped operator principal and audit
file, then binds to loopback. PORT alone fails before listening. Startup and
health need no model key; protected `/mcp` requests need the access credential.
Remote deployments inject verified identity and audit adapters through the SDK
and independently qualify TLS/issuer/hosting behavior.

```bash
curl --fail http://127.0.0.1:3001/health
```

Current response:

```json
{"status":"ok","server":"geowiz","version":"1.0.0"}
```

The SDK factory supplies that server version; the package version is 0.1.0.
A healthy port proves startup, not tool schemas, client isolation, professional
results or authorized persistence. Use an unused port; stop only your own
process with Ctrl-C.

## Transport and actual settings

| Setting | Actual behavior |
| --- | --- |
| `PORT` unset | stdio transport, managed as a child process by an MCP client |
| `PORT=3001` | HTTP transport only with explicit access configuration |
| `GEOWIZ_HTTP_CONFIG_FILE` | Private local-launch policy with credential/audit file references; see HTTP access setup |
| `GEOWIZ_MODEL_CONFIG_FILE` | Private model profile for stdio synthesis; HTTP uses `modelConfigFile` in its private access JSON |
| `GEOWIZ_CREDENTIAL_CONFIG_FILE` | Optional [credential resolver](../../../docs/credentials.md) for stdio; HTTP uses `credentialConfigFile` in its private access JSON |
| Storage | SDK defaults to `./data/geowiz`; approved findings use the explicitly configured private `review.sqlite` |
| `GEOWIZ_SOURCE_CONFIG_FILE` / `GEOWIZ_SOURCE_AUDIT_FILE` | Required private source/audit paths for stdio file reads; HTTP uses `sourceConfigFile` and its audit file |
| Input / output paths | Only configured approved sources are read; file-tool `outputPath` writes are denied |

`DATA_PATH` and `LOG_LEVEL` are not implemented environment settings here.
Setting them does not relocate persisted files, change log level or redact
outputs. [Source setup](DATA_SOURCES.md) supplies read-only root/grant/hash controls and
source audit; [correlated metadata export](../../../docs/employee-events.md) is optional.

Provider credentials must be injected through secret references outside prompts
and command history. Geologist and Geowiz share a configured production provider, with dedicated key
references. Follow [provider setup](../../../docs/model-providers.md).

## Use with the employee

Geologist uses the installed [Python MCP client](../../../sdk/python/README.md)
with the same private credential file as the launcher. Its imports/tests work independently;
the [generic-client test](HTTP_ACCESS.md#test-the-real-boundary-without-model-keys)
checks ingress now. Live providers, permitted sources and employee/task behavior
remain #674; the [initial LAS review baseline](LAS_REVIEW.md) is independently
tested without a paid model key. No model key grants tool authority.

## Persistence, containers and scaling

Geowiz holds HTTP session state and writes findings/artifacts. It is not
stateless infrastructure. Multiple clients/replicas require #668 isolation,
declared storage/concurrency and backend review enforcement; a load balancer
alone supplies none of those.

The [reference packaging guide](../../../docs/reference-packages.md) supplies
the tracked Dockerfile, declared helper archives, clean source builds and required
container journey. Workspace references are authoring conveniences; packed
dependencies are versioned, and extracted source uses explicit helper archives.
Build/test configuration is package-owned. Production archives use built code;
`pnpm start` runs `dist/index.js`, while `pnpm dev` runs TypeScript during editing.
Registry publication and hosted recipes are separate.

The portable container contract requires locked builds, explicit read-only
source and persistent output/state mounts, private networking, executing
identity/scopes, redacted audit and restart/restore tests. Do not publish a
floating-image, fixed 256MB budget or Kong/cloud recipe as certified support
without those results. See the [host matrix](../../../docs/deployment-support.md#support-matrix)
for optional VM/Fly.io/Cloud Run/GKE/Agent Runtime status.

Use the configured private [review SQLite store](HUMAN_REVIEW.md) for exact
human review and protected saves. These saves also require a separately installed
Python evaluation 0.3.0 wheel and private [qualification settings/evidence](../../../evaluations/docs/qualification.md).
Missing, expired or changed qualification blocks approval/continuation. Native
employee context remains its separate owned SQLite directory. Keep both current
stores and source audit on persistent
volumes; old database rollback and replicated execution remain unsupported.
#674 verifies the independently installed/container pair.

## Verification

Current no-key evidence includes the real generic-client ingress test and private
local launcher, plus shared session/schema/identity/scope regressions. Actual
professional cases, issuer/TLS deployment, protected review and employee
restart/restore still must pass before release support changes.
Record package and server versions separately, plus the actual runtime/model/
profile/image versions and limits. Follow [the MVP plan](../../../docs/mvp-release-plan.md).

## Optional event files

Add `eventConfigFile` only to the private HTTP launcher configuration, using the
[employee event setup](../../../docs/employee-events.md#configure-private-local-files).
It binds one approved assignment with a separate private JSONL destination.
A different deployment injects a trusted SDK event binding/export sink; it must
qualify its own durability and retention. The launcher remains portable local
reference evidence, not a mandatory cloud/SIEM integration.

The npm SDK archive includes the shared review core and qualification launcher.
The tool uses the portable evaluations/contracts Python environment for
qualification; it does not install an employee brain or native ADK.
