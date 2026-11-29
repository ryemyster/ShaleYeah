# Development MCP

This deterministic backend constructs supplied-priority development alternatives under dependency, resource, readiness, budget and horizon constraints. It returns exact quoted costs, phases/milestones and attributed progress for human review. The [Development Planner](../../agents/development-planner/README.md) supplies reasoning and cited questions; any compatible agent or MCP client can use this backend.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm type-check
pnpm lint
pnpm test
DEVELOPMENT_CONFIG_FILE=/absolute/private/binding.json pnpm start
```

`pnpm start` runs compiled `dist/index.js` over stdio. An unconfigured server exposes no work tools. Operator configuration binds exact task/source revisions, private files, read/export grants, audit correlation and optional enrolled reviewer/installed verifier. No model key is required by this backend.

The optional `examples/local-http.mjs` uses explicit local access/token configuration; remote operators supply authenticated HTTPS hosting. Source and human-review storage are separate from model-selected arguments.

Private recording documents reviewed analysis. The asset owner retains adopted FDP, FID/sanction, AFE/funding, vendor commitments, drilling/facility execution and regulatory authority. Technical fixtures do not establish professional acceptance.

Read [inputs](docs/INPUTS.md), [tools and review](docs/INTEGRATION.md), [calculation behavior](docs/HOW_IT_WORKS.md), [architecture](docs/ARCHITECTURE.md), [development](docs/DEVELOPMENT.md), [hosting](docs/DEPLOYMENT.md) and [testing](docs/LOCAL_TESTING.md).
