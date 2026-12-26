# Local and remote HTTP access

Geowiz accepts HTTP only with explicit identity and scope configuration. Use the
local example below for a single operator's private test environment. A remote
deployment supplies a trusted verifier and audit adapter through the
[SDK access API](../../../sdk/docs/http-access.md); it separately qualifies TLS,
issuer integration and source/review policy.

## Build and create a private local configuration

From the repository root:

```bash
pnpm install --frozen-lockfile
pnpm --dir contracts build
pnpm --dir connectors build
pnpm --dir sdk build
pnpm --dir servers/geowiz build
```

For a fresh local setup, this one-time command writes four private files outside the repository: a random
access credential, the [task and its source](DATA_SOURCES.md), the access event settings and the launcher's own
settings. It stops if one of them exists. Set `LAS_FILE` to a well log that you may use.

```bash
export SHALE_GEOWIZ_PRIVATE_DIR="$HOME/.config/shaleyeah/geowiz"
LAS_FILE=/absolute/path/to/your.las node --input-type=module <<'JS'
import { createHash, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
const dir = process.env.SHALE_GEOWIZ_PRIVATE_DIR;
await fs.mkdir(dir, { recursive: true, mode: 0o700 });
const inside = (name) => path.join(dir, name);
const write = async (name, value) => {
  await fs.writeFile(inside(name), typeof value === "string" ? value : JSON.stringify(value, null, 2), { mode: 0o600, flag: "wx" });
  return inside(name);
};
const las = await fs.realpath(process.env.LAS_FILE);
const value = createHash("sha256").update(await fs.readFile(las)).digest("hex");
const config = JSON.parse(await fs.readFile("servers/geowiz/examples/local-config.json", "utf8"));
const { connectorConfiguration: connector, task } = config;
connector.workspaceRoot = path.dirname(las);
connector.grant.expiresAt = new Date(Date.now() + 30 * 86_400_000).toISOString();
Object.assign(connector.sources[0], { locator: path.basename(las) });
Object.assign(connector.sources[0].evidence, { hash: { algorithm: "sha256", value }, asOf: new Date().toISOString() });
task.inputs = [{ id: connector.sources[0].evidence.id, revision: value, uri: `urn:sha256:${value}` }];
const accessTokenFile = await write("credential", randomUUID());
Object.assign(config, {
  directory: inside("state"),
  auditFile: inside("state/events.jsonl"),
  sensitiveFiles: [accessTokenFile],
  localOperator: { uid: process.getuid(), subjectId: connector.grant.subjectId },
  correlation: { runId: "local-run", traceId: randomBytes(16).toString("hex") },
});
await write("access.json", {
  geologyConfigFile: await write("geowiz.json", config),
  accessTokenFile,
  eventConfigFile: await write("access-events.json", {
    version: "0.1.0",
    context: { ...config.correlation, scope: task.scope, taskRevision: task.revision, qualification: config.qualification },
    producer: { id: "geowiz", version: "1.0.0" },
    jsonlFile: inside("access.jsonl"),
    required: true,
    timeoutMs: 5000,
  }),
  requireCorrelation: false,
  dataPath: inside("data"),
});
JS
```

**Then correct what the command cannot know,** in `geowiz.json`: the true date of the log (`asOf`), the customer,
asset and task, the unit of the depth curve, and the access and license notes. Never keep a date that is not the
log's own.

The caller gets the rights of the operator in that file: `source:read` for reading and describing, and, once you add
a [review](HUMAN_REVIEW.md), `geowiz:review` and `geowiz:save`. The launcher maps each tool to one of these. A
save also needs the reviewer's grant for exactly that work.

## Start and verify

```bash
PORT=3001 GEOWIZ_HTTP_CONFIG_FILE="$SHALE_GEOWIZ_PRIVATE_DIR/access.json" \
  pnpm --dir servers/geowiz start:http
```

The tracked [launcher](../examples/local-http.mjs) reads bounded regular private
files while rejecting final-component symlinks, checks ownership/permissions and binds to loopback.
It starts only if the credential is listed in `sensitiveFiles`, so that it can never appear in a result. This example requires OS
no-follow/private-file semantics; other hosts supply their qualified secret/
audit adapter through the portable SDK. Protect the parent directory through
operator OS permissions. The launcher never prints the credential.
Stop the owned process with Ctrl-C. Rotate its credential through the private
file and restart; no model-provider key is used for MCP access.

In another terminal:

```bash
curl --fail http://127.0.0.1:3001/health
```

The health response reports `geowiz` / `1.0.0`, supplied by the SDK factory.
The protected endpoint is `http://127.0.0.1:3001/mcp`. Generic MCP clients load
the dedicated credential securely and send `Authorization: Bearer ...` on every
request, including GET/DELETE; never place its literal value in shell history,
prompts or artifacts. `PORT=3001 pnpm start` without access configuration now
fails before listening. `pnpm start` with PORT unset retains STDIO.

## Test the real boundary without model keys

From `servers/geowiz`, after the builds above:

```bash
pnpm exec tsx --test tests/http-access.test.ts
```

The test runs the real backend and launcher with ephemeral private files and a
generic client outside the ShaleYeah employee: granted read succeeds, anonymous/
ungranted save requests fail, and audit excludes the token. It verifies permitted fixture bytes/provenance, but does not call a live model,
validate the tool's fixed domain scores or accept a geological interpretation. The SDK suite separately covers verified remote
identity, scope failures, stolen sessions, revocation and concurrent users.

The launcher writes who was let in or refused to the file of `eventConfigFile`, and Geowiz writes every read of a
source to `auditFile`. Both are flushed to disk before the work goes on, and a failed write stops it. They record
attempts and reads, not the quality of the work. This single-process example does not certify multi-process
durability, backup or delivery to a security system.

## Model and source credentials

Set `GEOWIZ_CREDENTIAL_CONFIG_FILE` to resolve model and source keys from Vault, the OS keychain or cloud identity,
with rotation and a fingerprint-only audit. See [credentials](../../../docs/credentials.md). For notes from a model,
set `GEOWIZ_MODEL_CONFIG_FILE` to the [model file](../../../docs/model-providers.md) that the Geologist uses too. The
server's own `accessTokenFile` stays a private file.

## Employee client and qualification

Geologist uses the installed [Python client](../../../sdk/python/README.md) and
loads the same private credential file through `GEOWIZ_MCP_ACCESS_TOKEN_FILE`, or resolves a
reference named by `GEOWIZ_MCP_ACCESS_TOKEN_REF`.
The actual pair's ingress controls and isolated installed-wheel checks pass;
see [employee testing](../../../agents/geologist/docs/LOCAL_TESTING.md).
These controls and the generic-client backend test supply bounded connection
evidence. They do not qualify a real model or a professional case.

Remote verifiers and private policies are operator services, separate from model
keys and agent prompts. The public SDK context preserves verified customer/
employee ownership and per-operation scopes. A session ID, Roman persona or
model-generated approval never grants access.

## Correlated employee events

With `"requireCorrelation": true` in the launcher's settings, Geowiz accepts only calls that carry the task's event
data, and links its own events to the ones of the caller. The Geologist sends them if
`GEOLOGIST_EVENT_CONFIG_FILE` is set. Follow
[private event configuration](../../../docs/employee-events.md#configure-private-local-files) and use the same
context on both sides. Missing or foreign data stops a call before it runs. If a result cannot be recorded, the
effect is reported as uncertain and the call is not repeated.

Leave it `false` for clients that know nothing about these events, such as Claude Desktop or your own MCP client.
