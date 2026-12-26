# Title Analyst architecture

Selected mode: **Stand-alone Agent with Progressive Disclosure (Skills)**. One native ADK employee loads current source detail and proposes cited observations. The installed employee runtime owns native execution, context selection and current-authority checks. No child specialists or custom reasoning loop are added.

`app/agent.py` holds the role: its instruction, its tools and its `EmployeeRole`. The shared runtime connects the model, keys, limits, events and context. `app/title_mcp.py` maps typed role arguments through the installed MCP client. `app/context_runtime.py` binds the role to the shared runtime, which keeps its sources, work and pending review references. `app/evaluation.py` parses the actual final response and calls the installed evaluation runner. `app/skills` holds the three procedures, each with a version and a hash. `app/service.py` starts the shared service host with this role.

The model writes a title, statements and quoted words. The backend finds the quotes, computes their positions and hashes, and does every calculation.

The independent Title backend owns exact arithmetic, original-text citations and durable consequential state. An enrolled title reviewer inspects the exact packet before private recording, unless the owner wrote a [policy](../../../servers/title/docs/AUTONOMY.md) for routine ones. Installed qualification is needed either way. Model confirmation does not approve work. Changed/revoked sources invalidate continuation; retained context cannot grant title clearance, filing, transfer, lease acceptance or capital authority.

A [memory](../../../sdk/employee/docs/MEMORY.md) across tasks is off until the owner sets it up. Only the enrolled title reviewer puts something into it, never model output.

The simple ADK CLI app follows its host's session lifecycle. Durable guarantees require `TitleAnalystRuntime.open` with an operator-owned catalog and current source callbacks. No warehouse, orchestrator, cloud host or vector service is required. See [integration](INTEGRATION.md) and [deployment](DEPLOYMENT.md).
