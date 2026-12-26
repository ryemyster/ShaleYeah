# Development — @shaleyeah/server-geowiz

## Setup

```bash
cd servers/geowiz
pnpm install
pnpm build
```

## Test commands

```bash
# Full test suite (run from servers/geowiz)
pnpm test

# One suite
node --import tsx --test tests/tool-surface.test.ts

# LAS and review suites with their 90% line-coverage gates (what CI requires)
pnpm test:las
pnpm test:review

# Or via Turborepo from the repo root
pnpm turbo test --filter=@shaleyeah/server-geowiz
```

## TDD workflow

1. Write an offline failing behavior test in `tests/` before changing source.
2. Add a typed MCP operation to the per-instance template. Keep credentials and
   trusted configuration out of tool arguments.
3. Implement the behavior and explicit failures. Use an injected SDK model runtime
   if the tool needs model synthesis; never substitute a vendor or fabricated answer.
4. Run package build/type/lint/tests and provider conformance. Delete displaced
   paths and update docs/changelog before a PR into develop.

[Provider qualification](../../../docs/model-providers.md) covers native SDK fixtures,
real protected transport controls and ADK role/HITL regressions. These fixtures
are not evidence of professional geological quality.

## Constraints

- Import maintained provider adapters through the shared TypeScript SDK.
- Enforce auth/scopes/ownership at the executing boundary; keep human confirmation
  distinct from backend authorization and professional acceptance.
- Do not put keys in prompts, files of findings, logs or tool discovery.
- Register a tool only when it has a working, reviewed path. A tool whose only
  answer is `unsupported_capability` wastes model calls and invites made-up
  answers; leave it out until its format profile is reviewed.
- Never return sample, demo or rule-of-thumb values in place of missing input.
  Return `unsupported_capability`, `unavailable` or a blocker instead.
- Classify failures and preserve missing data. A missing provider is not a success.

## File structure

```
servers/geowiz/
  src/
    index.ts             ← server template and all tool definitions
    configuration.ts     ← opens the operator's private file; lists the installed transports and formats
    geology-service.ts   ← reads the task's sources, measures them and writes the work for a finding
    employee-tools.ts    ← drafting, source and review tools
    source-tools.ts      ← wraps LAS tools: source grant, verified snapshot, LAS-only gate
    dataset-review.ts    ← describes maps, tables, databases and feeds
    formation-synthesis.ts ← optional model note, kept separate from measurements
    review-workflow.ts   ← what is particular to Geowiz in the shared human review
    tools/
      las-parse.ts       ← strict LAS 1.2 and 2.0 parser
      las-review.ts      ← per-curve observations and supplied assumptions
  tests/
    tool-surface.test.ts ← only working tools are listed; non-LAS gets unsupported_capability
    dataset-review.test.ts ← each other format through the real server, and a review that rests on a map
    las-*.test.ts        ← LAS parsing, review and reference checks
    configuration.test.ts, source-*.test.ts ← private file, grants, revisions, revocation and diagnostics
    finding-draft.test.ts ← what Geowiz writes for a finding, and what it refuses
    review-workflow.test.ts, http-access.test.ts, model-provider-boundary.test.ts
    sample-files/        ← the shared LAS fixture, and invented maps and tables in geology/
  docs/                  ← this directory
  package.json
  tsconfig.json
```

## Linting

```bash
pnpm turbo lint --filter=@shaleyeah/server-geowiz
# or
cd servers/geowiz && npx biome check src/
```

---

## See also

- [README](../README.md) — quick start, Claude Desktop config, tool table
- [ARCHITECTURE.md](ARCHITECTURE.md) — tool inventory, data flow, LLM call locations
- [HOW_IT_WORKS.md](HOW_IT_WORKS.md) — plain-language + technical lifecycle
- [INTEGRATION.md](INTEGRATION.md) — calling geowiz tools from an agent or MCP client
- [DEPLOYMENT.md](DEPLOYMENT.md) — stdio vs HTTP, Docker, Kong, production checklist
- [LOCAL_TESTING.md](LOCAL_TESTING.md) — running locally, testing tools directly
