# Developing the Market backend

Use the workspace setup in [Getting Started](../../../docs/GETTING_STARTED.md), then run these from `servers/market`:

```sh
pnpm build
pnpm type-check
pnpm lint
pnpm test
```

The tests need no key and no network, and at least 90% of the lines have to be covered.

- **Arithmetic belongs in `market-scenario.ts`.** The [evaluations](../../../evaluations/shaleyeah_evaluations/market.py) calculate the same results again on their own. Change both, and capture a new example of the server's output for their tests.
- **Never add a default price, factor or differential.** A missing value stays missing, with a reason.
- **Another EIA series needs configuration only.** Another publisher needs a reader in the SDK and an entry in [public data](../../../docs/public-data.md), after somebody has read its terms and tried a real file.
- Before you change a prompt or a rule, add a normal case, an edge case and a case that has to be refused.

See [architecture](ARCHITECTURE.md) and [local tests](LOCAL_TESTING.md).
