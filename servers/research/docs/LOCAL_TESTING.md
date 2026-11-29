# Local Testing — Research MCP Server

From this package:

```sh
pnpm test
pnpm lint
pnpm type-check
pnpm build
```

These checks need no paid key or local listener. Transport fixtures replace HTTP requests with in-memory response streams; model fixtures provide controlled JSON. The default SDK model path is also checked with its credential unset.

For source-mode development:

```sh
node --import tsx src/index.ts
```

For the compiled MCP entry:

```sh
pnpm build
pnpm start
```

Both use stdio when `PORT` is unset. An HTTP integration requires the shared SDK's configured host access policy and a separately issued client credential. See [integration](INTEGRATION.md).

A synthetic fixture or a passing package test establishes technical behavior for its declared case. Live source rights, professional source applicability and full employee workflow qualification require their own evidence.
