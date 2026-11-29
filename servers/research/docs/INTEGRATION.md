# Integration — Research MCP Server

Compatible MCP clients can call `conduct_market_research` and `analyze_competition`. Both return structured evidence objects. Competitor results use a named `competitors` array inside that object.

## Arguments

| Tool | Required | Optional |
| --- | --- | --- |
| `conduct_market_research` | `topic` | `scope`, `timeframe`, `sources`, `asOf`, `maxSourceAgeDays`, `outputPath` |
| `analyze_competition` | `region` | `competitors`, `analysisType`, `timeframe`, `sources`, `asOf`, `maxSourceAgeDays`, `outputPath`, `matchThreshold` |

Schemas reject unknown fields and invalid URLs. Host collection/model functions and credentials are excluded from tool arguments. Region normalization is query metadata; competitor identity stays unverified. The retained `matchThreshold` argument grants no evidence or identity authority.

## Response

Read `findings`, `sourceRecords`, `coverageGaps` and `status` together. Each citation contains a URL, normalized-text hash, quote and UTF-8 byte range. `keyFindings` contains the same literal quotations. `interpretation` and `disagreements` are separately marked unverified.

Unknown confidence, strategy and threat are null. Unsupported market trends, competitive projections and price forecasts remain empty. Exports retain unreviewed status and cannot be treated as approved shared memory.

## HTTP and agent clients

For HTTP, construct the SDK server with an explicit access policy and credentials as described in [HTTP access](../../../sdk/docs/http-access.md). `PORT` selects the listener; access and source permission are configured separately.

The existing Python wrapper uses `RESEARCH_MCP_URL`, including the `/mcp` endpoint, and `RESEARCH_MCP_ACCESS_TOKEN_FILE` for its private host-issued credential. A remote endpoint can be `https://research.example.com/mcp`. The wrapper's existing arguments remain usable; generic MCP clients can also set the new freshness fields directly.
