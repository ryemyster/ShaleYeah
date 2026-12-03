# Integrate Development Planner

Install this Python package and its declared contract, evaluation, MCP-client and employee-runtime dependencies. Configure `DEVELOPMENT_MCP_URL` and the separate private `DEVELOPMENT_MCP_ACCESS_TOKEN_FILE`. The default local endpoint is port 3011; use HTTPS remotely.

`create_development_planner_agent` accepts explicit model/backend configuration, credential resolution, event emitter and context hooks. Completed output contains exactly `work` and `development`; unavailable authorized inputs produce a JSON deferral. Backend tool arguments use exact task/source/evidence IDs and revisions, rather than paths or actor-supplied credentials.

For durable execution, open an installed ContextCatalog with authenticated principal, customer/asset/task/employee scope, private directory, retention/budget policy and current grant/source-authority callbacks. Seed the exact task and source metadata, then call `await DevelopmentPlannerRuntime.open(catalog, models, backend_config=backend, ...)` and `await runtime.run(prompt)`. Close the runtime after use. Stored source identity does not grant current access.

The role rebuilds current canonical work before retaining review context. ReviewSupervisor resumes exact approved recording without another model decision. A compatible external MCP can replace the backend if it preserves source, argument, receipt, error and authority contracts; transport compatibility alone does not qualify the external planner. See the [backend interface](../../../servers/development/docs/INTEGRATION.md).

Private recording documents reviewed analysis. The asset owner retains adopted FDP, FID/sanction, AFE/funding, vendor commitments, drilling/facility execution and regulatory authority. Technical fixtures do not establish professional acceptance.
