# Development — Research MCP Server

Use TypeScript and package-local pnpm commands for this backend. The ADK employee lives in `agents/research-analyst`.

```sh
pnpm test
pnpm lint
pnpm type-check
pnpm build
```

The test command discovers all package tests and requires at least 90% line coverage. Fixtures exercise supported quotes, missing/stale/contradictory sources, malformed or forged model output, known-secret handling, model outages, public tool results and the bounded HTTP reader without live network calls.

Write a failing behavior case before changing evidence logic. Preserve useful collection and parsing. Avoid inferring source quality or factual support from keyword matches, source count, region or list position.

Use the shared SDK for MCP and model invocation. Keep source dates and exact text witnesses intact. Interpretation remains unverified; an exact quote does not validate an unrelated paraphrase.

Research employee adoption (#688) owns durable source/context/review integration. This repair (#709) owns unsupported finding and fallback behavior. Keep those delivery boundaries explicit in the issue evidence and changelog.
