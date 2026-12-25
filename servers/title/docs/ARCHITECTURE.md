# Title backend architecture

Title is the deterministic source/review backend for a **Stand-alone Agent with Progressive Disclosure (Skills)**. It runs independently of the Python employee with a generic MCP client. Shared SDK serving handles the protocol, identity, audit and execution boundary.

`title-packet.ts` parses bounded supplied instruments, reconciles rational holdings/burdens and validates original UTF-8 citations. `title-service.ts` binds current task, bytes, source grants, scope, freshness, export permission and content scanning. `configuration.ts` states what is particular to this role: its three source references, its scopes and its format. `openLocalBinding` of the SDK reads the private file, the current rights and the enrolled people. The shared connector runtime is the only way to read a source. `public-records.ts` describes tables that an agency publishes, and `import-public-data.ts` is the command that fetches them.

`employee-tools.ts` exposes 13 bounded source/calculation/draft/review tools. The public entry advertises no work without configuration. `review-workflow.ts` says what is particular to this role, such as the private `record_title_packet` transition. The SDK's `DraftedReviewWorkflow` drafts the packet again and refuses any other. There is no other approval state machine.

The enrolled title reviewer, or a [policy](AUTONOMY.md) that the owner wrote, must approve the exact currently qualified packet. Model tools cannot approve work. Current sources, authority, evaluation and revision are checked again before private recording. This grants no legal title opinion, clearance, filing, curative, transfer, lease or capital authority.
