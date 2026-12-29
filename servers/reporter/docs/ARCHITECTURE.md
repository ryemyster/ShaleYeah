# Reporter backend architecture

The Reporter is the deterministic assembly and review backend for a **Stand-alone Agent with Progressive Disclosure (Skills)**. It runs without the Python employee, with any MCP client. The shared SDK handles the protocol, identity, audit and execution boundary.

| File in `src` | What it holds |
| --- | --- |
| `report.ts` | The rules of a report: how a value is written, what counts as a conflict, an unknown value or old evidence, and which numbers a summary may contain |
| `report-service.ts` | Reads the requirements and the reviewed work, checks for whom the work was shared, and drafts the report. Reading a task's sources comes from `TaskSourceService` of the SDK |
| `configuration.ts` | What is particular to this role: the reference to the requirements, its scopes and its formats. `openLocalBinding` of the SDK reads the private file, the current rights and the enrolled people |
| `employee-tools.ts` | 9 bounded tools. Without configuration none is offered |
| `review-workflow.ts` | The names of the review and what always needs a person. `DraftedReviewWorkflow` of the SDK assembles the report again and refuses any other |
| `server.ts`, `index.ts` | The server, and the entry that starts it |

The [shared connector runtime](../../../connectors/README.md) is the only way to read a source. Rights, bytes and age are checked again before a result leaves, and before a report is released. If one source cannot be read, there is no report: a reader could not see that something is missing.

The format of shared work and its checks are `parseSharedWork` in the [SDK](../../../sdk/README.md), because every employee's review can write it and more than one may read it.

The enrolled report owner, or a [policy](AUTONOMY.md) that the owner wrote, must approve the exact currently qualified report. Model tools cannot approve work. The Reporter draws no conclusion from a value: what it means, the specialist who prepared it has to say.
