# Reporter employee architecture

Selected mode: **Stand-alone Agent with Progressive Disclosure (Skills)**. One native ADK employee loads current reviewed work and writes the summary of a report. The installed employee runtime owns native execution, context selection and current-authority checks. No child specialists or custom reasoning loop are added.

`app/agent.py` holds the role: its instruction, its tools and its `EmployeeRole`. The shared runtime connects the model, keys, limits, events and context. `app/reporter_mcp.py` maps typed role arguments through the installed MCP client. `app/context_runtime.py` binds the role to the shared runtime, which keeps its sources, work and pending review references. `app/evaluation.py` parses the actual final response and calls the installed evaluation runner. `app/skills` holds the three procedures, each with a version and a hash. `app/service.py` starts the shared service host with this role.

The model writes a summary and names the findings that come first. The backend writes every value, assumption, open point and disclosure from the sources, and refuses a number that no source has.

The independent Reporter backend owns the sources, the assembly and durable consequential state. An enrolled report owner inspects the exact report before it is kept, unless the owner wrote a [policy](../../../servers/reporter/docs/AUTONOMY.md) for routine ones. Installed qualification is needed either way. Model confirmation does not approve work. Changed/revoked sources invalidate continuation; retained context grants no authority.

A [memory](../../../sdk/employee/docs/MEMORY.md) across tasks is off until the owner sets it up. Only the enrolled report owner puts something into it, never model output.

The simple ADK CLI app follows its host's session lifecycle. Durable guarantees require `ReporterRuntime.open` with an operator-owned catalog and current source callbacks. No warehouse, orchestrator, cloud host or vector service is required. See [integration](INTEGRATION.md) and [deployment](DEPLOYMENT.md).
