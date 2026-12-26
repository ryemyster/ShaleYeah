# Econobot architecture

Mode: shared contract/process only. This package is a deterministic TypeScript
MCP tool server, independently usable by the Economist or another compatible
agent. The employee's reasoning and own context remain separate.

`src/cash-flow.ts` owns the qualified periodic net-cash-flow calculations.
`src/scenario-service.ts` turns the operator's exports into inputs of that calculator and preserves
financial assumptions, currency and timing. The SDK's `TaskSourceService` reads the sources and checks
the task, the exact revision and the age for every use and again before an answer. Every basis
reference must resolve; ownership and price dates are reconciled with actual
source evidence. It does not reconstruct proprietary fiscal models.

`src/configuration.ts` binds private host files to the shared connector runtime,
current grants, read/export rights, content scanner and required audit sink.
This server has no other way to read a source.
Source IDs are not credentials. Changing bytes, task/source revisions or current
rights invalidates earlier work. The default local file mode attests operator
rights; enterprise hosts must supply their own authoritative identity/permissions.

`src/review-workflow.ts` says what is particular to this role. The SDK's `DraftedReviewWorkflow`
derives the current work and scenario again on prepare, inspection, human decision and private
save, and refuses any other. Full source text is available to the enrolled human; model tools receive
bounded pages and canonical computed objects. No human approval tool is exposed
through MCP. Installed qualification and exact-revision grants are required;
transactional private storage and replay return the same completed outcome.

`src/import-public-data.ts` is a separate command for [published data](PUBLIC_DATA.md): it fetches the
files through the connector runtime and writes one private table. `src/eia-prices.ts` reads EIA's spot
prices, and the SDK's `collectTable` chosen rows and columns of a CSV table. Neither changes a value.
The table is one more source of a task and never replaces the operator's price deck.

`src/employee-tools.ts` supplies bounded query/command mappings and safe errors.
Cancellation reaches source reads and review preparation.

`src/index.ts` retains the three direct calculation tools. Without private
configuration they require no model, source files or database. Optional host
synthesis uses the shared model adapter and remains unreviewed text. It cannot
change calculations or authorize spending. A configured employee workflow adds
its own private SQLite review store and portable installed evaluation verifier.
No warehouse, orchestrator or single cloud is required.
