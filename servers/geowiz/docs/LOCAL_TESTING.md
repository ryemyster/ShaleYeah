# Testing Geowiz locally

Geowiz is the TypeScript MCP backend; the Geologist employee is a separate
ADK/Python package. Build from the repository root:

```bash
pnpm install --frozen-lockfile
pnpm --dir sdk build
pnpm --dir servers/geowiz build
```

From `servers/geowiz`:

```bash
pnpm type-check
pnpm lint
pnpm test
pnpm test:extraction
```

Existing server/tool checks use declared fixtures. `tests/http-access.test.ts`
runs real loopback HTTP, the private local launcher and an external MCP client
with an ephemeral dedicated credential. It checks granted read, anonymous/
ungranted save denial and redacted ingress audit. No model key or live source is
required; observed completeness does not certify geological accuracy.

For a manual listener, follow [HTTP access setup](HTTP_ACCESS.md). PORT alone
fails before listening. Health establishes startup; `/mcp` requires configured
identity/scopes. SDK tests separately cover sessions, schemas, remote identity
and concurrent users.

The installed Geologist client passes protected connection controls. Run
[employee Python checks](../../../agents/geologist/docs/LOCAL_TESTING.md)
independently. Real models and professional quality are open in the
[trial](https://github.com/ryemyster/ShaleYeah/issues/853). The initial LAS input and review checks have [their own page](LAS_REVIEW.md).
Run `pnpm test:review` after building Geowiz to exercise the real generic MCP
client, enrolled human CLI and protected save/restart controls at 90% coverage.
Agent confirmation alone does not authorize persistence.
`test:extraction` builds exported source and installs the declared unit/helper
archives and wheels into clean temporary directories. It runs the actual pair,
compatible external MCP, context/qualified-review recovery and archive checks.
It needs Python 3.12/uv plus Node/npm; it runs no paid model calls. For the separate
container gate and reproducible reports, see [reference proof](../../../docs/reference-packages.md).

Archive controls allow the SDK's root `MIGRATION.md` as a regular file only when
both its archive and package identity match the SDK. The negative controls first
require a passing unmodified bundle, then reject private files, links, changed
dataset bytes, foreign-package guides, nested content, directory substitutions
and a spoofed SDK archive name.

| Symptom | Next step |
| --- | --- |
| Explicit trust/config error | Follow HTTP access setup or use managed STDIO with PORT unset |
| HTTP 401 | Resolve the dedicated credential or valid identity for this resource |
| HTTP 403 | Check trusted ownership, tool/resource scopes and host/origin policy |
| HTTP 503 before dispatch | Check required audit availability and configured capacity/timeouts |
| Build/import error | Build SDK, then Geowiz, using declared dependencies |

See [integration](INTEGRATION.md) and [deployment](DEPLOYMENT.md).

## Correlated reference trace

Run `pnpm test:las` from this package for the numeric LAS reference, real
MCP source controls and a 90 percent line-coverage gate on the LAS,
annotation and source-boundary modules. `pnpm test` runs every suite, including
`tests/tool-surface.test.ts`, which checks that only working tools are listed and
that a non-LAS source gets `unsupported_capability` rather than demo data.

[Generate the complete fixture trace](../../../docs/employee-events.md#generate-an-operator-readable-fixture-trace)
after building contracts, connectors, SDK and this server. It uses the actual
protected local launcher and native ADK with two offline provider transports.
It checks source hashes, client/backend parents and excluded credentials/content.
Successful tool execution remains separate from the missing-judge evaluation and
authored human-review fixtures.

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `geologist-installed-http.json` beside the extraction report, binding
the actual catalog/schema, distribution, profile and lock identities.

See the [technical qualification runbook](../../../docs/mvp/technical-qualification.md)
for the finite mode/composition matrix, authoring-fixture dependencies, commands,
CI evidence admission and limits. A denied local listener is an execution limit;
the required hosted control must pass before acceptance.
