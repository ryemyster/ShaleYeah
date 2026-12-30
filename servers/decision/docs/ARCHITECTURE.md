# Decision backend architecture

Decision is the deterministic source and review backend for a **Stand-alone Agent with Progressive Disclosure (Skills)**. It runs without the Python employee, with any MCP client. The shared SDK handles the protocol, identity, audit and execution boundary.

| File in `src` | What it holds |
| --- | --- |
| `investment-packet.ts` | The rules of this role. Parses the three exports, checks each specialist's work against its review, and compares metrics, price, cost and exposure with the mandate |
| `shown-results.ts` | What the employee sees of a calculation: who approved each work, which limit binds, shares in percent, and that nobody has decided. The packet for the review is not changed by it |
| `investment-service.ts` | The views and the drafted work. Reading, quoting and drafting from documents come from `EvidencePacketService` of the SDK |
| `configuration.ts` | What is particular to this role: its three source references, its scopes and its formats. `openLocalBinding` of the SDK reads the private file, the current rights and the enrolled people |
| `employee-tools.ts` | 12 bounded tools. Without configuration none is offered |
| `review-workflow.ts` | The names of the review and what always needs a person. `DraftedReviewWorkflow` of the SDK drafts the packet again and refuses any other |
| `import-public-data.ts` | The command that fetches [published lease bids](PUBLIC_DATA.md) |
| `server.ts`, `index.ts` | The server, and the entry that starts it |

The [shared connector runtime](../../../connectors/README.md) is the only way to read a source. Rights, bytes and age are checked again before a result leaves, and before a packet is recorded.

The enrolled investment owner, or a [policy](AUTONOMY.md) that the owner wrote, must approve the exact currently qualified packet. Model tools cannot approve work. Nothing here shows what an asset is worth, that a specialist is right or that an investment is suitable. A private record commits no capital, makes no offer, certifies no reserves and discloses nothing.
