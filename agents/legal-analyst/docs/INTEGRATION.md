# Integrating Legal Analyst

Most hosts start the [service](../README.md#talk-to-it). To embed the employee, use `create_legal_analyst_agent` for an embedded ADK agent, passing explicit model configuration, MCP connection, event emitter and optional context hooks. Use `LegalAnalystRuntime.open(catalog, config, ...)` for retained working context, fresh source authorization before model dispatch, exact review references and restart behavior. Shared helpers are installed dependencies; runtime code does not import another employee's source.

Set `LEGAL_MCP_URL` and `LEGAL_MCP_ACCESS_TOKEN_FILE` for the independent Legal-compatible MCP service. The installed client validates the selected MCP profile, resolves private credentials at dispatch, preserves safe failures and emits correlated events. Keep customer/asset/task/principal authorization in the host/backend. Tool arguments cannot choose credentials, principals, URLs or output paths.

The ten backend tools are documented in the [Legal backend](../../../servers/legal/README.md). The employee writes a title, statements and quoted words. The backend finds the quotes, computes their positions and hashes, and checks what applies. People get plain language. If a request asks for JSON, as an evaluation does, the answer has only `work` and `legal`, or an explicit `deferred` string.

For a review the employee sends its statements and quotes with a new revision. The backend drafts again, and its own draft is submitted with host-owned context. Only the pending review reference is kept, never an approval. The shared review supervisor resumes `record_legal_memo` after a person or the owner's policy approved it; the executing backend still enforces current authority and qualification.

Human decisions use the separate [backend API/CLI](../../../servers/legal/docs/INTEGRATION.md). A compatible service must preserve these source, revision, privacy and human-review contracts. Semantic/professional correctness and vendor access need separate qualification.
