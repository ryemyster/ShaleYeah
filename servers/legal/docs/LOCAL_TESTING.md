# Testing the Legal backend locally

From this directory:

```sh
pnpm build
pnpm type-check
pnpm lint
pnpm test
```

The generic protocol test launches the compiled stdio entry as a separate process. It discovers tools, reads real owner-only operator exports, computes an exact Unicode citation, prepares review, invokes the separate human CLI, restores review state and rejects revoked access. It needs no TCP listener or model key.

Focused source/review tests cover current grants, changed bytes, quote identity, provision scope/effective dates, required question/source/conflict coverage, request changes, rejection, approval, replay and restart. Workflow unit tests use an explicit qualification double; the human CLI test confirms that a missing installed qualification cannot approve.

For the native employee checks, install its locked Python package and follow [Legal Analyst local testing](../../../agents/legal-analyst/docs/LOCAL_TESTING.md). It works with four sources: the three exports and a file of regulations. Offline provider fixtures are distinct from live-model quality evaluation. Bind-dependent HTTP and independent packaging/container controls remain required integration checks for the final artifact; a local environment restriction does not turn them into a pass.

The native test writes one `LEGAL_NATIVE_CHILD` summary per successful Python
child. Failures report the same fixed phase names with elapsed time, configured
deadline, exit code and termination signal. Raw child output, command arguments
and credential paths are excluded from failure summaries. The native child
deadline remains 60 seconds; human/qualification children retain 30 seconds.

`elapsedMs` covers the complete child lifetime. `runtimeElapsedMs` starts after
the fixture imports, so their difference includes startup and exit overhead.
`sourceCalls` counts source-authority metadata attempts, `modelCalls` counts
actual generation attempts and `countCalls` counts token-count attempts. These
are fixture measurements; a restarted scripted sequence still reports only
the requests it actually made. They do not measure live-model job quality.

Run the controlled diagnostic regression separately with:

```sh
pnpm exec node --import tsx --test tests/native-child.test.ts
```

## Installed HTTP qualification

The owning extraction command also runs the packaged HTTP launcher with its
actual private access/source/review configuration and installed employee.
Anonymous denial, generic catalog discovery, native provider work, enrolled
exact review, server restart/continuation and source revocation are required.
Model responses remain explicit offline fixtures; MCP HTTP uses its real transport.
The run writes `legal-installed-http.json` beside the extraction report, binding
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
