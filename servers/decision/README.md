# Decision MCP

Decision compares supplied metrics, price, costs and portfolio exposure with a declared mandate, and keeps the reviewed work of each specialist with its limits and dissent, for a human investment owner. The independent [Investment Chair](../../agents/investment-chair/README.md) uses this backend for source access, exact arithmetic and protected review. Any compatible MCP client can call it.

A metric counts only in the unit, period and valuation basis of the mandate, and nothing is converted. A value outside the limits, an unknown, a dissent and a conflict stay in the result. No model key is needed for the backend.

## Run

From this directory, with Node >=26 and the declared dependencies installed:

```sh
pnpm build
DECISION_CONFIG_FILE=/absolute/private/decision.json pnpm start
```

Keep `PORT` unset for an MCP client's stdio child. Stdout carries protocol messages. With no source binding, the server advertises no work tools. The [input guide](docs/INPUTS.md) describes the three exports and the private configuration. [Import published lease bids](docs/PUBLIC_DATA.md) adds what others paid for offshore leases.

For protected local HTTP:

```sh
PORT=3013 DECISION_HTTP_CONFIG_FILE=/absolute/private/decision-http.json node examples/local-http.mjs
```

The example needs separate private access, source, event and review settings and binds to loopback. A port alone supplies no identity or source rights. See [deployment](docs/DEPLOYMENT.md).

## Tools and review

`read_investment_inputs` and the bounded reads show the permitted sources and documents. `cite_investment_evidence` finds quoted words and computes their position and hash. `make_investment_decision`, `calculate_bid_strategy` and `analyze_portfolio_fit` give views of the supplied facts. `draft_investment_packet` takes quoted words, finds every quote and returns canonical `work` and `investment` objects. See the [tool contract](docs/INTEGRATION.md).

`prepare_review` binds the exact work, context and evaluation. An enrolled human inspects the source bytes, asks for changes, rejects or approves with a separate command. An owner's [policy](docs/AUTONOMY.md) may approve routine packets; it is off by default. `record_investment_packet` needs current installed qualification and the grant of exactly that approval. A restart or a repeated call creates no second record.

Nothing here shows what an asset is worth, that a specialist is right or that an investment is suitable. A private record commits no capital, makes no offer, certifies no reserves and discloses nothing.

## Check and package

```sh
pnpm type-check
pnpm lint
pnpm test
node scripts/check-extraction.mjs --bundle /absolute/empty/investment-bundle --report /absolute/private/extraction.json
python3 scripts/check-containers.py --bundle /absolute/investment-bundle --report /absolute/private/containers.json
```

The complete suite needs loopback HTTP. Extraction builds independent source, npm archives and Python wheels, tests a generic client and a compatible external service, and records artifact and lock hashes. Support claims need passing reports on the tested revision.
