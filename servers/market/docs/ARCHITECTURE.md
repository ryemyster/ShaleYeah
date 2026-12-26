# Market backend architecture

This TypeScript MCP (Model Context Protocol) package compares prices and scenarios of one assigned task and guards their review. The [Market Analyst](../../../agents/market-analyst/README.md) is a separate ADK/Python employee. ADK owns the employee's reasoning. This backend owns the arithmetic and the review gates.

| Module | Responsibility |
| --- | --- |
| `src/configuration.ts` | What is particular to this role: its three source references, scopes and format. `openLocalBinding` of the SDK reads the private file, and the shared connector runtime reads the sources |
| `src/market-service.ts` | The task's work on the SDK's `TaskSourceService`. It joins published series to the operator's own |
| `src/market-scenario.ts` | The shapes of the inputs and all arithmetic. It reads no file and no clock |
| `src/import-public-data.ts` | The [import of published prices](PUBLIC_DATA.md), a separate command. The SDK's `eia-series.ts` reads EIA's answers |
| `src/employee-tools.ts`, `src/server.ts` | The tools, and the server around them |
| `src/review-workflow.ts` | The review of one exact packet, on the SDK's shared workflow. Market drafts it again and refuses any other |

## Published series

- **The server never fetches from a publisher.** The import is a command that the operator runs. It reads live through the connector runtime with an allowlist, a grant, a registered hash and an audit, and writes a private file. A task reads that file like any other source.
- **What a published file may hold is limited:** a benchmark, a regional average or a heat content. A file that claims to hold the operator's realized price is refused.
- **Supplied is not chosen.** Only a series that the mandate names is used. The packet then says in its limitations that an average or a published heat content was used.

The runtime depends on the installed `@shaleyeah/sdk`, `@shaleyeah/connectors` and Zod packages, not on another employee's code. See [deployment](DEPLOYMENT.md) for HTTP and [the employee workflow](EMPLOYEE_WORKFLOW.md) for the binding, the installed qualification and the review.
