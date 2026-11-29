# Integration

Install the employee wheel and its declared contracts, evaluation, MCP-client and employee-runtime wheels. Import `create_research_analyst_agent` from `app.agent` or `ResearchAnalystRuntime` from `app.context_runtime`; the backend has no dependency on this Python package.

Supply an installed `MCPClientConfig` to `create_research_analyst_agent(backend_config=...)` to use another compatible endpoint. Discovery does not resolve credentials. Tools accept task/source/document references, not model-selected URLs, file paths, providers or credentials. All endpoints must implement the current Research schemas, including exact citations and private review operations.

Environment configuration uses `RESEARCH_MCP_URL`, `RESEARCH_MCP_ACCESS_TOKEN_FILE`, `RESEARCH_MCP_TIMEOUT_SECONDS` and `RESEARCH_MCP_REQUEST_TIMEOUT_SECONDS`. Default budgets are 30 seconds total and 10 seconds per request. For installed human-review qualification choose a request budget large enough for the verifier, such as 30 seconds with a 45-second total budget. Credentials and principal identity stay outside model arguments.

For retained context, open the role runtime with the installed `ContextCatalog`, current context grant and source-authority providers. Put the exact task and SourceArtifacts into the catalog, then run through the native ADK runtime. Reopen the catalog/runtime to continue. A changed task revision or revoked grant blocks use of earlier selections. The role captures all successful source identities and binds exact current context before preparing review.

The backend's normalized snapshot hook is the seam for public, internal or licensed exports. The operator chooses the mapping, credential resolver, current grant, content scanner and audit sink. File exports use owner-only JSON bindings. A URL, named vendor or available portal does not establish permission, freshness, mapping correctness or redistribution rights. Vendor-native and paid live access remain unverified.
