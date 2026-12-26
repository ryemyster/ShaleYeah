# Risk Analyst architecture
The primary mode is **Stand-alone Agent with Progressive Disclosure (Skills)**. One native ADK (Agent Development Kit) employee uses metadata discovery and bounded source detail. It has no delegated children.

`app/agent.py` holds the role: its instruction, its tools and its `EmployeeRole`. The shared runtime connects the model, keys, limits, events and context. `app/risk_analysis_mcp.py` maps role operations through the installed MCP (Model Context Protocol) client. `app/context_runtime.py` binds the role to the shared runtime, which keeps its sources, work and pending review references. `app/skills` holds the three procedures, each with a version and a hash. `app/evaluation.py` grades the actual final response, with trusted observations supplied separately by the host.

Risk Analysis owns source hashes, current grants, deterministic arithmetic, policy coverage, enrolled human decisions and private recording. Its durable business transitions are backend enforced; ADK confirmation alone grants no business authority.

`app/service.py` starts the shared service host with this role.

Context is private to customer, asset, task and employee. Successful source references are reauthorized before retention or use; malformed, duplicate, stale or revoked evidence blocks continuation. Review preparation rederives work before it enters the catalog. Pending review references survive restart, while approval grants remain in the backend. A [memory](../../../sdk/employee/docs/MEMORY.md) across tasks is off until the owner sets it up. Only the enrolled risk owner puts something into it, never model output.

Agents and tools install separately through declared contracts, client and runtime packages. Neither the coordinator nor a cloud deployment is required. Framework, provider and storage types remain adapter-local.
