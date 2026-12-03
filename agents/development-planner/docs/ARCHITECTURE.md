# Development Planner architecture

The selected mode is **Stand-alone Agent with Progressive Disclosure (Skills)**, implemented by one native ADK agent without child agents. The backend is independently installed and owns deterministic source access, planning arithmetic and durable review transitions.

`ConfiguredModel` supplies owner-bound provider/model configuration, budgets and separate credential resolution. `DevelopmentPlannerTools` maps typed role operations through the installed MCP client. `DevelopmentPlannerRuntime` extends the installed `EmployeeRuntime`: it retains authorized source identities, checks canonical work before assembling review context, and checkpoints pending review references across restart. Human grants stay outside model memory.

The installed ContextCatalog enforces customer/asset/task/employee scope, current grant/source callbacks, bounded retrieval, freshness, retention and deletion. Events retain scoped metadata and correlation with redaction. A shared deterministic ReviewSupervisor can continue an exact approved private-record transition. The model has no approval tool.

Private recording documents reviewed analysis. The asset owner retains adopted FDP, FID/sanction, AFE/funding, vendor commitments, drilling/facility execution and regulatory authority. Technical fixtures do not establish professional acceptance.
