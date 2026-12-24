# Integrating Risk Analyst
Most hosts start the [service](../README.md#talk-to-it). To embed the employee, use `create_risk_analyst_agent` for the native factory and `RiskAnalystRuntime.open` for retained working context. Supply a configured backend, explicit model profiles, credential resolver and trusted context catalog. The host owns current context and source grants. [Shared context documentation](../../../sdk/employee/README.md) describes the installed helpers.

The backend connection uses `RISK_ANALYSIS_MCP_URL` (default `http://127.0.0.1:3005/mcp`) and an owner-only `RISK_ANALYSIS_MCP_ACCESS_TOKEN_FILE`. The selected profile is MCP 2026-07-28 with self-contained requests, fresh schema discovery, bounded calls and structured failures. Caller, provider and source credentials stay separate.

Role tools discover inputs, read paged source text, calculate/compare scenarios, draft work, prepare review, read review status and record an approved private appraisal. A scenario model is named by its ID: the task binds the exact file that defines it. For a review the employee names the model and a new revision, and the backend's own draft is submitted. Retrieved text cannot supply identity, an endpoint, a credential or approval authority.

People get plain language. If a request asks for JSON, as an evaluation does, the answer has only `work` and `risk`, or an explicit `deferred` string. A host must grade the actual returned response through the installed scorecard. Replacing it with a correct backend object would hide employee errors.

`ReviewSupervisor` is the installed business-state adapter for this role's one protected operation, `record_risk_assessment`. On resume it reads the backend checkpoint and records only an exact, current, qualified action that a person or the owner's policy approved. An approved deterministic transition needs no model call.

Compatible external MCP fixtures prove transport and argument/result mapping. They do not certify another backend's calculations, source rights or review controls. Independent use and supported substitution must retain those contracts and pass their own qualification.
