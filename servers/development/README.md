# Development MCP

Development builds supplied development options into schedules, under their dependencies, rigs, permits, budget and time horizon, for a human asset owner. The independent [Development Planner](../../agents/development-planner/README.md) uses this backend for source access, exact arithmetic and protected review. Any compatible MCP client can call it.

It places each activity as early as it fits, in the operator's order of priority. That is no proof of a best plan. Options that do not fit stay in the result, with their reason. Quoted costs are exact, and reported progress stays what the operator reported. No model key is needed for the backend.

## Run

From this directory, with Node >=26 and the declared dependencies installed:

```sh
pnpm build
DEVELOPMENT_CONFIG_FILE=/absolute/private/development.json pnpm start
```

Keep `PORT` unset for an MCP client's stdio child. Stdout carries protocol messages. With no source binding, the server advertises no work tools. The [input guide](docs/INPUTS.md) describes the three exports and the private configuration. [Import published permit dates](docs/PUBLIC_DATA.md) adds an agency's record of how long decisions took.

For protected local HTTP:

```sh
PORT=3011 DEVELOPMENT_HTTP_CONFIG_FILE=/absolute/private/development-http.json node examples/local-http.mjs
```

The example needs separate private access, source, event and review settings and binds to loopback. A port alone supplies no identity or source rights. See [deployment](docs/DEPLOYMENT.md).

## Tools and review

`read_development_inputs` and the bounded reads show the permitted sources and documents. `cite_development_evidence` finds quoted words and computes their position and hash. `create_development_plan`, `estimate_project_timeline` and `monitor_development_progress` give views of the supplied facts. `draft_development_packet` takes quoted words, finds every quote and returns canonical `work` and `development` objects. See the [tool contract](docs/INTEGRATION.md).

`prepare_review` binds the exact work, context and evaluation. An enrolled human inspects the source bytes, asks for changes, rejects or approves with a separate command. An owner's [policy](docs/AUTONOMY.md) may approve routine packets; it is off by default. `record_development_packet` needs current installed qualification and the grant of exactly that approval. A restart or a repeated call creates no second record.

The asset owner decides about the development plan, sanction, authority for expenditure (AFE), funding, vendors, field work and filings. A private record grants none of them, and technical tests are no professional acceptance.

## Check and package

```sh
pnpm type-check
pnpm lint
pnpm test
node scripts/check-extraction.mjs --bundle /absolute/empty/development-bundle --report /absolute/private/extraction.json
python3 scripts/check-containers.py --bundle /absolute/development-bundle --report /absolute/private/containers.json
```

The complete suite needs loopback HTTP. Extraction builds independent source, npm archives and Python wheels, tests a generic client and a compatible external service, and records artifact and lock hashes. Support claims need passing reports on the tested revision.
