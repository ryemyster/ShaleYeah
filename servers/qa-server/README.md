# QA MCP

QA runs approved rules on the permitted data and says what they found: which rule failed, on which row, with which value, and what could not be checked. It works for a human data owner. The independent [Quality Assurance employee](../../agents/quality-assurance/README.md) uses this backend for observed results and protected review. Any compatible MCP client can call it.

Rules are data that the owner approves, and never code. FAIL, UNTESTED and ERROR stay what they are, whatever is decided about them. An empty value is unknown, and a zero is a zero. No model key is needed for the backend.

## Run

From this directory, with Node >=26 and the declared dependencies installed:

```sh
pnpm build
QA_CONFIG_FILE=/absolute/private/qa.json pnpm start
```

Keep `PORT` unset for an MCP client's stdio child. Stdout carries protocol messages. With no source binding, the server advertises no work tools. The [input guide](docs/INPUTS.md) describes the rules, the policy, the data and the private configuration. [Import published wells](docs/PUBLIC_DATA.md) adds a table of an agency to compare with.

For protected local HTTP:

```sh
PORT=3004 QA_HTTP_CONFIG_FILE=/absolute/private/qa-http.json node examples/local-http.mjs
```

The example needs separate private access, source, event and review settings and binds to loopback. A port alone supplies no identity or source rights. See [deployment](docs/DEPLOYMENT.md).

## Tools and review

`read_quality_inputs` shows the rules, the files and what the owner allows. `run_quality_tests` runs the rules and keeps the result. `generate_quality_report` reads it again, with every defect and its place in the file. `draft_disposition` proposes a repair, a delay or an exception, and returns canonical `work` and `disposition` objects. See the [tool contract](docs/INTEGRATION.md).

`prepare_review` binds the exact work, context and evaluation. An enrolled human inspects the source bytes, asks for changes, rejects or approves with a separate command. An owner's [policy](docs/AUTONOMY.md) may approve routine dispositions; it is off by default. `record_disposition` needs current installed qualification and the grant of exactly that approval. A restart or a repeated call creates no second record.

Nothing here shows that data is right. A private record keeps the decision about a defect: it corrects no data, lowers no rule, and is no certificate and no release.

## Check and package

```sh
pnpm type-check
pnpm lint
pnpm test
node scripts/check-extraction.mjs --bundle /absolute/empty/qa-bundle --report /absolute/private/extraction.json
python3 scripts/check-containers.py --bundle /absolute/qa-bundle --report /absolute/private/containers.json
```

The complete suite needs loopback HTTP. Extraction builds independent source, npm archives and Python wheels, tests a generic client and a compatible external service, and records artifact and lock hashes. Support claims need passing reports on the tested revision.
