# Local testing

Run `pnpm build`, `pnpm type-check`, `pnpm lint` and `pnpm test` here. The test suite requires the separately installed Python Research employee for actual native source/context/review controls. Run `uv sync --locked` in that employee package first.

`pnpm test:extraction` builds independent source, declared wheels and a production archive, runs installed clients and checks current source/review/restart/qualification. It retains artifact and lock hashes in its report. No new container tooling is used.

HTML regression tests run near-budget malformed inputs in killable child
processes with a five-second ceiling, so a blocked JavaScript regex cannot hang
the test runner. They also cover quoted attributes, raw-text comparisons, nested
excluded content, incomplete tails, Unicode and entity handling. The plain
JavaScript production client checks the compiled archive's exported normalizer;
it runs after development-only tools have been removed from the installation.

The test-only stdio adapter runs a real separate backend process through the installed MCP client without opening a local listener. This qualifies the declared source/tool/review path, not production HTTP access. Synthetic files and offline model/source fixtures establish technical behavior only; live vendor rights, actual operator truth and professional acceptance remain unverified.


The HTTP example's policy r2 is checked against the configured public tool
registry, including read/review/record scopes:

```sh
pnpm exec node --import tsx --test tests/http-access-policy.test.ts
```

This checks source configuration without starting the launcher. Full declared
HTTP transport/principal/source/review qualification remains part of the final
whole-candidate acceptance in #693.

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `research-installed-http.json` beside the extraction report, binding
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
