# Integration

Create `ResearchPacketService` with current task/source references, a fetchSource callback, content guard, bounded source age and clock. Source acquisition receives only exact references and the separately authenticated principal. Supply `ResearchReviewWorkflow` for durable private review and use `createResearchTemplate` or `ResearchServer` to expose the constrained tools.

`loadResearchBinding` supports actual owner-only JSON operator exports. `createResearchSnapshotHook` supports host-selected normalized public-download/internal-api snapshots, optional credential references, current scoped read/export grants, content scanning and required audit. It rechecks grant/revision/freshness after asynchronous acquisition. Map licensed exports through an operator-owned authorized source seam; no vendor-native or paid connector is qualified here.

Use a generic MCP stdio client against the compiled entry point. For HTTP hosting use the installed server access boundary, TLS and an independently authenticated principal; `examples/local-http.mjs` is a local integration example. Local stdio fixtures do not certify deployed HTTP access.

Human review is separate: `node examples/review.mjs inspect REVIEW_ID NEW_PRIVATE_PACKET_FILE`, then `decide REVIEW_ID PACKET_DIGEST approve|reject|request_changes PRIVATE_REASON_JSON`. Set `RESEARCH_CONFIG_FILE` for both. The reviewer is enrolled outside model input. Approval requires exact current qualification installed by the operator; model-supplied passing eval text is insufficient. The employee resumes through `record_research_packet`; retries do not create duplicate records.
