# Local SDK testing

From the SDK package after installing locked workspace dependencies:

```sh
pnpm build
pnpm type-check
pnpm lint
pnpm test
```

The test command discovers every current `tests/*.test.ts` suite. Missing or
empty required directories fail. Tests cover models, transport/results, source
and event boundaries, review/private files and domain/file utilities. Local HTTP
controls require a host that permits a loopback listener; hosted checks retain
those controls when a sandbox forbids listeners.

## Focused checks

```sh
pnpm exec node --import tsx --test tests/runtime-retirement.test.ts
pnpm exec node --import tsx --test tests/model-provider.test.ts tests/llm-client.test.ts
pnpm exec node --import tsx --test tests/mcp-server-transport.test.ts tests/mcp-http-access.test.ts
pnpm exec node --import tsx --test tests/file-formats.test.ts tests/parsers-las.test.ts tests/parsers-gis.test.ts tests/parsers-excel.test.ts
```

Retirement checks cover the public 0.4 API, removal of stale compiled files and an
actual packed archive. Their temporary dependency links are build/export fixtures,
not independent-installation proof. Required source/archive/wheel checks in the
owning role jobs exercise independent installed consumers. Model controls use
offline fixtures; paid/live provider claims require separate evidence.

## Events and private configuration

```sh
pnpm exec node --import tsx --test tests/events.test.ts tests/mcp-employee-events.test.ts tests/mcp-stdio-events.test.ts
pnpm exec node --import tsx --test tests/private-json.test.ts
pnpm test:employee-review
```

These controls cover foreign bindings, failure before/after dispatch, optional
sink health, invalid results, protocol-only stdout and bounded owner-only reads.
The broader review suite checks executing review, qualification and private files
with its package coverage floor. The
[reference trace](../../docs/employee-events.md#generate-an-operator-readable-fixture-trace)
adds native source/context/evaluation/review observations without live keys.

The supported API is documented in [integration](INTEGRATION.md). SDK 0.3 callers
should read the [migration guide](../MIGRATION.md) before upgrading.
