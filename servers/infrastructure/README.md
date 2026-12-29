# Infrastructure MCP

Infrastructure compares supplied pipeline and facility capacity with the peak demand of a project, checks which map layers cover the site, adds quoted costs and lists requirements, for a human planning owner. The independent [Infrastructure Planner](../../agents/infrastructure-planner/README.md) uses this backend for source access, exact arithmetic and protected review. Any compatible MCP client can call it.

Rated capacity stays apart from available capacity. Streams, units and coordinate systems must match, and nothing is converted. A shortfall, an unknown and a conflict stay in the result. No model key is needed for the backend.

## Run

From this directory, with Node >=26 and the declared dependencies installed:

```sh
pnpm build
INFRASTRUCTURE_CONFIG_FILE=/absolute/private/infrastructure.json pnpm start
```

Keep `PORT` unset for an MCP client's stdio child. Stdout carries protocol messages. With no source binding, the server advertises no work tools. The [input guide](docs/INPUTS.md) describes the three exports and the private configuration. [Import published pipelines](docs/PUBLIC_DATA.md) adds an agency's list of pipeline segments.

For protected local HTTP:

```sh
PORT=3012 INFRASTRUCTURE_HTTP_CONFIG_FILE=/absolute/private/infrastructure-http.json node examples/local-http.mjs
```

The example needs separate private access, source, event and review settings and binds to loopback. A port alone supplies no identity or source rights. See [deployment](docs/DEPLOYMENT.md).

## Tools and review

`read_infrastructure_inputs` and the bounded reads show the permitted sources and documents. `cite_infrastructure_evidence` finds quoted words and computes their position and hash. `plan_pipeline`, `size_facilities`, `estimate_costs` and `assess_compliance` give views of the supplied facts. `draft_infrastructure_packet` takes quoted words, finds every quote and returns canonical `work` and `infrastructure` objects. See the [tool contract](docs/INTEGRATION.md).

`prepare_review` binds the exact work, context and evaluation. An enrolled human inspects the source bytes, asks for changes, rejects or approves with a separate command. An owner's [policy](docs/AUTONOMY.md) may approve routine packets; it is off by default. `record_infrastructure_packet` needs current installed qualification and the grant of exactly that approval. A restart or a repeated call creates no second record.

Nothing here shows that a connection exists, that capacity is contracted, that land is free or that a permit was granted. A private record approves no route or layout, construction, purchase, right of way, contract, permit, safety or legal question.

## Check and package

```sh
pnpm type-check
pnpm lint
pnpm test
node scripts/check-extraction.mjs --bundle /absolute/empty/infrastructure-bundle --report /absolute/private/extraction.json
python3 scripts/check-containers.py --bundle /absolute/infrastructure-bundle --report /absolute/private/containers.json
```

The complete suite needs loopback HTTP. Extraction builds independent source, npm archives and Python wheels, tests a generic client and a compatible external service, and records artifact and lock hashes. Support claims need passing reports on the tested revision.
