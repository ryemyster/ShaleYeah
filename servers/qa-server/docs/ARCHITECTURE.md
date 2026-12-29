# QA backend architecture

QA is the deterministic checking and review backend for a **Stand-alone Agent with Progressive Disclosure (Skills)**. It runs without the Python employee, with any MCP client. The shared SDK handles the protocol, identity, audit and execution boundary.

| File in `src` | What it holds |
| --- | --- |
| `qa-data.ts` | Turns a table, a list of rows or a work product into rows that rules can check, and knows the place of each value in the file |
| `qa-rules.ts` | The eight kinds of rules, what each one finds, and the counts |
| `qa-service.ts` | Runs the rules, keeps the result and drafts a disposition. Reading a task's sources comes from `TaskSourceService` of the SDK |
| `qa-store.ts` | The kept results: private, for one task, and never changed |
| `qa-disposition.ts` | What may be proposed about a result, by the owner's policy |
| `configuration.ts` | What is particular to this role: the references to its rules and its policy, how long a result is kept, its scopes and its formats. `openLocalBinding` of the SDK reads the private file, the current rights and the enrolled people |
| `employee-tools.ts` | 9 bounded tools. Without configuration none is offered |
| `review-workflow.ts` | The names of the review and what always needs a person. `DraftedReviewWorkflow` of the SDK drafts the disposition again and refuses any other |
| `import-public-data.ts` | The command that fetches [published wells](PUBLIC_DATA.md) |
| `server.ts`, `index.ts` | The server, and the entry that starts it |

The [shared connector runtime](../../../connectors/README.md) is the only way to read a source. Rights, bytes and age are checked again before a result leaves, and before a disposition is recorded. A file that is missing, changed or broken is part of the result: its rules are UNTESTED or ERROR. A missing right stops the work.

The enrolled data owner, or a [policy](AUTONOMY.md) that the owner wrote, must approve the exact currently qualified disposition. Model tools cannot approve work. Nothing here shows that data is right. A private record keeps the decision about a defect: it corrects no data, lowers no rule, and is no certificate and no release.
