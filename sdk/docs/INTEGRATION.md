# Integrating the TypeScript SDK

MCP tool servers use `@shaleyeah/sdk` for transport, configured models, private
configuration, review/qualification and events. ADK/Python employees use the
separate `sdk/employee`, `sdk/python` and `evaluations` wheels and call tools over
MCP. The optional coordinator is not required for a standalone unit.

## Build and consume

From the repository root with locked dependencies installed:

```sh
pnpm --dir contracts build
pnpm --dir sdk build
pnpm --dir servers/research build
```

A consuming TypeScript package declares `@shaleyeah/sdk`. Workspace authoring uses
`workspace:*`; packed distributions replace it with a declared dependency version.
Use the [SDK server example](../README.md#quick-start) for the current subclass,
schema and startup API. Each server's own docs describe its binding and tools.

`MCPServer.start()` selects stdio when PORT is absent. HTTP requires explicit
identity, credential/verifier, host/origin policy, operation scopes and audit
configuration; PORT selects the transport but does not supply authority. See
[HTTP access](http-access.md) and the server's private `examples/local-http.mjs`.
A tool schema cannot grant access to files, a reviewer identity or a protected write.

## Models, errors and records

Use `createModelRuntime` for declared provider profiles, owner-scoped credentials
and bounded native adapter calls. Retained optional consumers may use `callLLM`.
Native Python employees configure their own providers through installed helpers;
model-provider and MCP credentials are separate.

`RetryableToolError`, `PermanentToolError` and model error classification preserve
failure intent. A dispatched write with an uncertain result is not replayed as a
setup retry. Work products, task/context/source records and review decisions use
`@shaleyeah/contracts`; SDK domain schemas are not interchangeable with those
portable employee records.

## Review, source and package boundaries

Hosts install task/source/principal bindings. Current rights, exact qualified
human decisions and approved destinations are checked by the executing backend.
SDK review/event/private-read helpers support that boundary; model prose and a
client-supplied approval flag do not establish authority.

Source/archive/wheel qualification installs declared helpers outside the checkout
and exercises the installed employee/tool pair. A passing import or archive
listing alone does not prove the whole integration. Use the package-local
qualification commands and [reference packaging guide](../../docs/reference-packages.md).

## SDK 0.4 compatibility

The [migration guide](../MIGRATION.md) lists all removed 0.3 runtime exports and
replacement boundaries. External callers are not inventoried by a repository
search; retain an existing pinned artifact until its application is migrated.
This source change does not publish or delete a registry version.
