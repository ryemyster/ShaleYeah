# Drilling MCP

Drilling checks supplied well options and evidence for a human drilling engineer. The independent [Drilling Engineer](../../agents/drilling-engineer/README.md) uses this backend for source access, exact arithmetic and protected review. Any compatible MCP client can call it.

It keeps measured depth (MD) apart from true vertical depth (TVD), checks units and the reference datum, converts feet to metres exactly, and adds quoted lines and sequential phases. Hazards, mitigation reviews and offset wells stay as the operator supplied them. The total of a quoted scope is not the cost of a well. No model key is needed for the backend.

## Run

From this directory, with Node >=26 and the declared dependencies installed:

```sh
pnpm build
DRILLING_CONFIG_FILE=/absolute/private/drilling.json pnpm start
```

Keep `PORT` unset for an MCP client's stdio child. Stdout carries protocol messages. With no source binding, the server advertises no work tools. The [input guide](docs/INPUTS.md) describes the three exports and the private configuration. [Import published offset wells](docs/PUBLIC_DATA.md) adds an agency's list of wells.

For protected local HTTP:

```sh
PORT=3003 DRILLING_HTTP_CONFIG_FILE=/absolute/private/drilling-http.json node examples/local-http.mjs
```

The example needs separate private access, source, event and review settings and binds to loopback. A port alone supplies no identity or source rights. See [deployment](docs/DEPLOYMENT.md).

## Tools and review

`read_drilling_inputs` and the bounded reads show the permitted sources and documents. `cite_drilling_evidence` finds quoted words and computes their position and hash. `design_drilling_program`, `estimate_well_costs` and `assess_drilling_risks` give views of the supplied facts. `draft_drilling_packet` takes quoted words, finds every quote and returns canonical `work` and `drilling` objects. See the [tool contract](docs/INTEGRATION.md).

`prepare_review` binds the exact work, context and evaluation. An enrolled human inspects the source bytes, asks for changes, rejects or approves with a separate command. An owner's [policy](docs/AUTONOMY.md) may approve routine packets; it is off by default. `record_drilling_packet` needs current installed qualification and the grant of exactly that approval. A restart or a repeated call creates no second record.

Exact arithmetic and quotes do not show that a design is sound, that a quote is complete or that an operation is safe. A private record grants no spud, authority for expenditure (AFE) or capital, field operations, well control, safety certification or professional acceptance.

## Check and package

```sh
pnpm type-check
pnpm lint
pnpm test
node scripts/check-extraction.mjs --bundle /absolute/empty/drilling-bundle --report /absolute/private/extraction.json
python3 scripts/check-containers.py --bundle /absolute/drilling-bundle --report /absolute/private/containers.json
```

The complete suite needs loopback HTTP. Extraction builds independent source, npm archives and Python wheels, tests a generic client and a compatible external service, and records artifact and lock hashes. Support claims need passing reports on the tested revision.
