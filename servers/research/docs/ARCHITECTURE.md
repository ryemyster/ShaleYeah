# Research backend architecture

Research is the deterministic source and review backend for a **Stand-alone Agent with Progressive Disclosure (Skills)**. It runs without the Python employee, with any MCP client. The shared SDK handles the protocol, identity, audit and execution boundary.

| File in `src` | What it holds |
| --- | --- |
| `research-packet.ts` | The rules of this role. Parses the three exports, finds quotes, and compares dates, coverage and repeated sections |
| `research-service.ts` | The views and the drafted work. Reading a task's sources comes from `TaskSourceService` of the SDK |
| `configuration.ts` | What is particular to this role: its three source references, its scopes and its formats. `openLocalBinding` of the SDK reads the private file, the current rights and the enrolled people |
| `employee-tools.ts` | 10 bounded tools. Without configuration none is offered |
| `review-workflow.ts` | The names of the review and what always needs a person. `DraftedReviewWorkflow` of the SDK drafts the packet again and refuses any other |
| `import-publications.ts` | The command that fetches [published documents](PUBLIC_DATA.md) |
| `server.ts`, `index.ts` | The server, and the entry that starts it |

The [shared connector runtime](../../../connectors/README.md) is the only way to read a source. Rights, bytes and age are checked again before a result leaves, and before a packet is recorded.

The enrolled research owner, or a [policy](AUTONOMY.md) that the owner wrote, must approve the exact currently qualified packet. Model tools cannot approve work. Nothing here shows that a report is true, that sources agree or that a document is relevant. A private record publishes nothing, approves no conclusion and gives no investment, legal or reserves advice.
