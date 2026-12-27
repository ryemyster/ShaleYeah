# Drilling backend architecture

Drilling is the deterministic source and review backend for a **Stand-alone Agent with Progressive Disclosure (Skills)**. It runs without the Python employee, with any MCP client. The shared SDK handles the protocol, identity, audit and execution boundary.

| File in `src` | What it holds |
| --- | --- |
| `drilling-packet.ts` | The rules of this role. Parses the three exports, and checks identity, depths, units, datum, sections, quoted lines, phases, hazards and offsets. |
| `drilling-service.ts` | The views and the drafted work. Reading, quoting and drafting from documents come from `EvidencePacketService` of the SDK |
| `configuration.ts` | What is particular to this role: its three source references, its scopes and its formats. `openLocalBinding` of the SDK reads the private file, the current rights and the enrolled people |
| `employee-tools.ts` | 12 bounded tools. Without configuration none is offered |
| `review-workflow.ts` | The names of the review and what always needs a person. `DraftedReviewWorkflow` of the SDK drafts the packet again and refuses any other |
| `import-public-data.ts` | The command that fetches a [published table](PUBLIC_DATA.md) |
| `server.ts`, `index.ts` | The server, and the entry that starts it |

The [shared connector runtime](../../../connectors/README.md) is the only way to read a source. Rights, bytes and age are checked again before a result leaves, and before a packet is recorded.

The enrolled drilling engineer, or a [policy](AUTONOMY.md) that the owner wrote, must approve the exact currently qualified packet. Model tools cannot approve work. Exact arithmetic and quotes do not show that a design is sound, that a quote is complete or that an operation is safe. A private record grants no spud, authority for expenditure (AFE) or capital, field operations, well control, safety certification or professional acceptance.
