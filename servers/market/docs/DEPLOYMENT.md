# Running the Market backend

Market runs as an ordinary Node/TypeScript MCP process with installed shared SDK dependencies. No orchestrator, external database or paid feed is required. The optional employee review store uses local durable storage.

## Local stdio

After workspace dependency setup, from `servers/market`:

```sh
pnpm build
pnpm start
```

A generic MCP client may launch the compiled `node dist/index.js` entry. The process uses standard input/output for the protocol. See [configuration](../README.md#host-configuration).

## Protected HTTP

An HTTP deployment must construct the server with the [SDK's explicit access, identity/scope and audit configuration](../../../sdk/docs/http-access.md). A host can use `ServerFactory.createServer(createMarketTemplate(hostOptions))` and supply `ServerRuntimeOptions` at construction. `PORT` selects the listener only after that configuration exists; `PORT=3007` alone is rejected. Keep the MCP access token apart from the key of a data publisher.

`examples/local-http.mjs` loads `MARKET_HTTP_CONFIG_FILE`, an owned private JSON
file declaring `marketConfigFile`, `accessTokenFile`, `eventConfigFile` and
`dataPath`. All paths are absolute. The employee binding must include the MCP
token file in `sensitiveFiles`. Event configuration uses the shared required
JSONL emitter contract. The helper binds explicit local identity, tool scopes and
redacted audit; setting `PORT` alone supplies none of those.

The server and employee Dockerfiles consume the independent extraction bundle.
The tool image installs its own evaluation-only verifier without the employee app;
the employee image has no backend store. Both images declare a non-root user.
Run `scripts/check-extraction.mjs` and `scripts/check-containers.py` against the
intended artifacts before deployment. No published image, gateway installation
or production deployment is claimed.
