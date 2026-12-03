# Local testing

Build and run the package suite:

```sh
pnpm build
pnpm test
```

No cloud, paid API key, database or listening HTTP port is required. The generic
client launches the built server over standard input/output, discovers its
tools, runs known cash flows and checks that incomplete legacy requests fail.
Unavailable IRR remains a successful calculation response with a null metric;
malformed requests are tool errors.

The pure tests cover published NPV/IRR fixtures, literal zeros, negative and high
rates, ambiguity, solver limits, unsupported periods, currency and scenario
mismatch. See [calculation rules](HOW_IT_WORKS.md) for their practical limits.
Use build before tests because protocol controls execute dist/index.js.

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `economist-installed-http.json` beside the extraction report, binding
the actual catalog/schema, distribution, profile and lock identities.

See the [technical qualification runbook](../../../docs/mvp/technical-qualification.md)
for the finite mode/composition matrix, authoring-fixture dependencies, commands,
CI evidence admission and limits. A denied local listener is an execution limit;
the required hosted control must pass before acceptance.

The packaged launcher records access denials with the accepted `blocked` event
status and `errorCode: access_denied` (#810). Installed HTTP checks require
anonymous/scope denial to retain 401/403 with valid redacted audit. They also
make the owned audit journal unavailable, require 503, and restore its bytes;
required audit failure must still prevent access.
