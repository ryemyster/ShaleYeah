# Decision MCP

This deterministic backend prepares source-bound investment comparisons for an advisory diligence packet. It checks the exact specialist work and separate review records, preserves dissent and limits, compares supplied economics with a declared mandate, reconciles price/cost/funding ceilings and calculates declared portfolio concentration. The [Investment Chair](../../agents/investment-chair/README.md) selects tools and proposes cited observations; compatible MCP clients can use the backend independently.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm type-check
pnpm lint
pnpm test
DECISION_CONFIG_FILE=/absolute/private/binding.json pnpm start
```

The compiled `dist/index.js` entry runs over stdio. A server without an operator binding advertises no work tools. The private binding selects the exact task and three source exports, current read/export grants, audit correlation, an optional enrolled human reviewer and the installed qualification verifier. This backend does not require a model credential.

Private packet recording authorizes retaining the exact advisory material for its enrolled owner. Investment or capital approval, binding bids and transactions, professional/legal/fiduciary conclusions, disclosure, publication and shared-memory promotion require separate authority. The optional Chief of Staff coordinates work and cannot approve these actions.

Read [inputs](docs/INPUTS.md), [tools and review](docs/INTEGRATION.md), [calculations](docs/HOW_IT_WORKS.md), [architecture](docs/ARCHITECTURE.md), [evaluation](docs/EVALUATIONS.md), [development](docs/DEVELOPMENT.md), [hosting](docs/DEPLOYMENT.md) and [testing](docs/LOCAL_TESTING.md).
