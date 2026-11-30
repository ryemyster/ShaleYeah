# Architecture

The primary mode is **Stand-alone Agent with Progressive Disclosure (Skills)**. A native ADK employee selects original sections and tools on demand. The independent TypeScript MCP backend owns deterministic source reconciliation and the executing private-review boundary. Shared installed model/provider, source, context, evaluation, event and EmployeeReviewSupervisor components provide the common contracts.

`app/agent.py` owns the role instructions and configured model. `infrastructure_mcp.py` maps named tools to the installed MCP client. `context_runtime.py` binds durable employee-private context, and `evaluation.py` grades actual returned output against trusted host observations. The backend separates packet calculation, guarded source access, operator configuration, source hooks, tool schemas and exact human review.

Human approval is enforced by the backend's persisted revision-bound workflow and installed qualification. Native tool confirmation or model prose cannot grant approval. The server exposes no human approve/decide tool to the model. Credentials remain separate from prompts, output, audit and retained context.

Private packet recording grants no final route or layout, construction or field execution, procurement or capital approval, ROW or commercial commitment, permit/safety/legal certification, publication, shared-memory promotion or professional authority. Those decisions remain with the qualified human owner.
