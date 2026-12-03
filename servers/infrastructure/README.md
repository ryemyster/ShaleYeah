# Infrastructure MCP

This deterministic backend compares supplied pipeline/facility capacity, peak demand, geographic coverage, quoted costs and source-reported requirements. It preserves unknowns, shortfalls and conflicts for a planning owner. The [Infrastructure Planner](../../agents/infrastructure-planner/README.md) supplies reasoning and cited observations; any compatible MCP client can use the backend.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm type-check
pnpm lint
pnpm test
INFRASTRUCTURE_CONFIG_FILE=/absolute/private/binding.json pnpm start
```

The compiled `dist/index.js` entry runs over stdio. An unconfigured server exposes no work tools. Private operator configuration binds exact task/source revisions, read/export grants, event correlation, optional enrolled human reviewer and installed verifier. The backend requires no model credential.

Private packet recording grants no final route or layout, construction or field execution, procurement or capital approval, ROW or commercial commitment, permit/safety/legal certification, publication, shared-memory promotion or professional authority. Those decisions remain with the qualified human owner.

Read [inputs](docs/INPUTS.md), [tools and review](docs/INTEGRATION.md), [calculations](docs/HOW_IT_WORKS.md), [architecture](docs/ARCHITECTURE.md), [evaluation](docs/EVALUATIONS.md), [development](docs/DEVELOPMENT.md), [hosting](docs/DEPLOYMENT.md) and [testing](docs/LOCAL_TESTING.md).
