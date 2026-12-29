# Reporter MCP

The Reporter assembles a private report from work that other employees prepared and their reviewers approved. It works for a human report owner. The independent [Reporter employee](../../agents/reporter-agent/README.md) uses this backend, and any compatible MCP client can call it.

The server writes every value, unit, assumption, open point and disclosure from the sources, and leaves none out. Only the summary and the choice of highlights are the caller's own words, and a number in the summary that stands in no source is refused. A zero is a zero, and an unknown value stays unknown. No model key is needed for the backend.

## Run

From this directory, with Node >=26 and the declared dependencies installed:

```sh
pnpm build
REPORTER_CONFIG_FILE=/absolute/private/reporter.json pnpm start
```

Keep `PORT` unset for an MCP client's stdio child. Stdout carries protocol messages. With no source binding, the server advertises no work tools. The [input guide](docs/INPUTS.md) describes the requirements, how another employee's reviewer shares work, and the private configuration.

For protected local HTTP:

```sh
PORT=3009 REPORTER_HTTP_CONFIG_FILE=/absolute/private/reporter-http.json node examples/local-http.mjs
```

The example needs separate private access, source, event and review settings and binds to loopback. A port alone supplies no identity or source rights. See [deployment](docs/DEPLOYMENT.md).

## Tools and review

`read_report_inputs` shows what the owner asks for, and whose reviewed work there is. `read_reviewed_work` returns one work as it was approved. `check_report_sources` lists conflicts, unknown values and old evidence. `draft_report` assembles the report and returns canonical `work` and `publication` objects. See the [tool contract](docs/INTEGRATION.md).

`prepare_review` binds the exact work, context and evaluation. An enrolled human inspects the source bytes, asks for changes, rejects or approves with a separate command. An owner's [policy](docs/AUTONOMY.md) may approve routine reports; it is off by default. `release_report` needs current installed qualification and the grant of exactly that approval. A restart or a repeated call creates no second record.

A released report lies in a private place. Nothing here publishes or sends it, certifies reserves or decides about an investment.

## Check and package

```sh
pnpm type-check
pnpm lint
pnpm test
node scripts/check-extraction.mjs --bundle /absolute/empty/reporter-bundle --report /absolute/private/extraction.json
python3 scripts/check-containers.py --bundle /absolute/reporter-bundle --report /absolute/private/containers.json
```

The complete suite needs loopback HTTP. Extraction builds independent source, npm archives and Python wheels, tests a generic client and a compatible external service, and records artifact and lock hashes. Support claims need passing reports on the tested revision.
