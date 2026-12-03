# Deployment

Research MCP runs on Node.js 22.13 or later. Build this package and start the
compiled stdio entry point with an owner-only source/review configuration:

```sh
pnpm build
RESEARCH_CONFIG_FILE=/absolute/private/research.json node dist/index.js
```

Use `pnpm pack` to produce the Node package archive. An independent installation
must also supply its declared SDK, contract and connector packages from the
operator's chosen registry or archives. The installed entry point is
`node_modules/@shaleyeah/server-research/dist/index.js`. Qualification builds the
standalone source separately. The production-archive check then launches the
installed compiled package without repository source or development-only tools.

The [separate Python employee](../../../agents/research-analyst/README.md) owns
ADK and model configuration. Persist the backend's review store and source/grant
configuration on private operator-controlled storage. A separately authenticated
enrolled reviewer inspects exact source and work revisions before private
recording. Install qualification evidence bound to the current code and packet;
fixture qualification grants no professional or publication authority.

For HTTP hosting, configure the installed MCP access policy and the operator's
TLS boundary. Local stdio fixtures do not certify deployed HTTP access. The host
collection utility retains its 1 MiB response and 64 KiB text limits, while the
host supplies URL/network policy and current source rights. Live vendor mapping,
operator data and professional acceptance require separate verification.
