# Market Analyst architecture

Market Analyst uses **Stand-alone Agent with Progressive Disclosure (Skills)**.
One ADK agent selects tools and requests bounded source detail. ADK owns its
reasoning loop; the shared employee runtime owns model budgets, private context
and lifecycle callbacks. The separate Market MCP service owns source arithmetic,
current authority, exact review state and protected recording.

| Component | Responsibility |
| --- | --- |
| `app/agent.py` | The role: its instruction, its tools and its `EmployeeRole`. The shared runtime connects the model, keys, limits, events and context |
| `app/skills/` | The three procedures, each loaded when a question needs it. `skills.lock.json` holds their versions and hashes |
| `app/market_mcp.py` | What the employee sends to each tool of Market. It writes words, and never a price |
| `app/context_runtime.py` | The role on the shared runtime, which keeps permitted sources, the draft and the pending review across a restart |
| `app/service.py` | Start the shared service host with this role |
| `app/evaluation.py` | Parse the actual final response and grade it against trusted host observations |
| `app/review_supervision.py` | The one operation that the shared supervisor resumes after approval |

The host supplies task, scope, source authority, retention and model profiles.
`MarketAnalystRuntime.open` assembles permitted context before model dispatch and
uses `include_contents="none"`; retained records replace raw prior chat replay.
Revocation or input revision changes prevent continued use of old evidence.
Raw model text never promotes itself to working or shared knowledge.

The backend reads exact mandate, series and assumptions JSON. It preserves native
units, location, observation periods, publication vintage and retrieval time.
Applicable heat content, supplied or published, is required for gas volume/energy conversion.
Explicit future assumptions cannot become observed or licensed forward prices.

Review preparation re-drafts the proposed interpretation from current sources,
checks the exact work and scenario, and supplies the host's current context.
The human inspects a private packet and separately approves, rejects or requests
changes, or lets a [policy](../../../servers/market/docs/AUTONOMY.md) approve routine packets. Installed qualification and current source rights are checked at both
approval and execution. A restart can resume only that exact approved operation,
with replay returning the original stored result.

The agent and backend use declared shared packages. Neither imports another
specialist's implementation. The optional orchestrator is outside this package's
runtime. See [integration](INTEGRATION.md) and [evaluation](EVALUATIONS.md).
