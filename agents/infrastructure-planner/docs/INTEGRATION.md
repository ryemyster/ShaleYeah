# Integrate Infrastructure Planner

Install this Python package and its declared contracts, evaluations, MCP-client and employee-runtime dependencies. Configure the separate backend endpoint/credential and model/provider configuration described in the README.

`create_infrastructure_planner_agent` accepts explicit model/backend configuration, credential resolution, events and context hooks. Returned JSON contains exactly `work` and `infrastructure`; unavailable authorized inputs produce a JSON deferral. Named tool arguments carry exact task/evidence/source revisions, with actor and filesystem authority supplied by the host.

For durable use, open the installed ContextCatalog with authenticated principal, customer/asset/task/employee scope, private directory, retention/budget policy and current grant/source-authority callbacks. Seed exact task/source metadata, then call `await InfrastructurePlannerRuntime.open(catalog, models, backend_config=backend, ...)`, `await runtime.run(prompt)` and `await runtime.close()`. Retained identity never grants current source access.

The role rebuilds canonical work before retaining review context. ReviewSupervisor resumes exact approved private recording without another model decision. A compatible external MCP may replace the backend when it preserves the source, schema, error, receipt and authority contracts. Protocol compatibility alone does not qualify that peer's planning correctness.

Private packet recording grants no final route or layout, construction or field execution, procurement or capital approval, ROW or commercial commitment, permit/safety/legal certification, publication, shared-memory promotion or professional authority. Those decisions remain with the qualified human owner.
