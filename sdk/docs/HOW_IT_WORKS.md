# How the SDK works

The TypeScript SDK is a library used by MCP tool servers. It shares transport,
models, events, review and file/domain helpers so each server can concentrate on
its own tools. It does not run an employee or select a hosting platform.

A Python employee calls an independently running tool server over MCP. The server
uses SDK helpers and the shared business-record package. Python employees install
their own context, provider, protocol and evaluation helpers; they do not import
the TypeScript SDK.

```text
Python employee ── MCP ── TypeScript tool server ── TypeScript SDK
      │                          │                       │
      └────────── shared business records ────────────────┘
```

`pnpm build` replaces this SDK's dist directory and compiles its TypeScript. The
published-format archive contains built JavaScript/types and a migration guide.
Independent consumer checks install declared archives and wheels outside the
checkout; a package build alone is a smaller check.

The server uses stdio by default. A configured PORT selects HTTP, which also
requires explicit access policy, identity, credentials and audit. Transport state
is separate from durable employee context and protected review state.

Model calls use configured provider adapters or the retained optional Anthropic
helper. Source rights, exact human review and private recording are checked at
the executing boundary. Model output cannot approve an operation.

Read [integration](INTEGRATION.md), [local checks](LOCAL_TESTING.md), and the
[SDK 0.4 migration](../MIGRATION.md) for the relevant API and evidence limits.
