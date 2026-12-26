# Architecture

Curve-smith is independent MCP tooling for the **Stand-alone Agent with Progressive
Disclosure (Skills)** Reservoir Engineer. It has no agent reasoning loop and
requires no coordinator.

`arps.ts` owns finite numerical integration/cutoff behavior. `decline-fit.ts` finds the
decline that is closest to a well's rates, for the b that the engineer declared. `type-curve.ts`
fits each well with it and forms an equal-well mean. `type-curve-tools.ts` offers the two
calculations that need no private configuration.
`forecast-service.ts` reconciles units/time/grain and operating basis, separates training/holdout and constructs canonical work.
`configuration.ts` reads the private binding and gives its sources to the shared connector
runtime (`@shaleyeah/connectors`), which decides access and verifies each file. The SDK's
`TaskSourceService` checks the task, the exact revision and the age of each source for every use
and again before an answer. This server has no source reading of its own.

`period-history.ts` keeps monthly volumes as they were reported, and turns them into daily rates
only as the engineer declared. `import-production.ts` is a separate command for
[published production](PRODUCTION_DATA.md): it fetches the files through the connector runtime and
writes one private history. `production-table.ts` maps a publisher's columns to it. A new publisher
needs a new layout in `examples/layouts`, not new code. `production-error.ts` lets only a safe code
out of a refusal.

`employee-tools.ts` exposes bounded MCP calls with current trusted principals,
timeouts/cancellation and typed failures. `review-workflow.ts` says what is particular to this
role. The SDK's `DraftedReviewWorkflow` does the rest: it drafts the work again and refuses any other. Separate enrolled
human authority and installed qualification gate the exact private save. Model
text and native confirmation cannot grant it.

The package declares its contract, connector identity and SDK dependencies and
has its own build configuration. Python grading lives in the independent
evaluation package. Required redacted events correlate source/task/tool/context/
review work; host configuration supplies identity, current grants and secrets.
