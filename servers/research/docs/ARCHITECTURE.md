# Architecture — Research MCP Server

This TypeScript package owns two independently callable MCP tools. The Research Analyst ADK package is a separate consumer.

## Modules

| Module | Responsibility |
| --- | --- |
| `src/index.ts` | Public schemas, SDK tool handlers, trusted template configuration and optional JSON export |
| `src/tools/market-research.ts` | Market research request mapping and bounded default source collection |
| `src/tools/competitive-analysis.ts` | Competitor request mapping and source-reported activity with unknown identity/strategy/threat |
| `src/tools/research-evidence.ts` | Source/date checks, exact quote witnesses, coverage, model output validation and unverified interpretation |
| `src/tools/web-fetch.ts` | HTTP(S) syntax checks, bounded UTF-8 retrieval and retained HTML normalization |

Both tools share one evidence checker and use the installed SDK's tool factory and `callLLM`. There is no new employee reasoning loop or provider framework.

## Trust boundaries

`createResearchTemplate({ collect, invokeLLM, now, sensitiveValues })` accepts trusted host functions. These functions and credential values are outside the MCP argument schema. Retrieved text and model output are untrusted data; the model cannot add approval, confidence or source-access rights.

URL validation checks syntax and rejects embedded credentials or credential-bearing query parameters. The host remains responsible for permitted source selection, network access and licensing. A valid URL is not an access grant. HTTP identity/scopes use the [shared SDK access contract](../../../sdk/docs/http-access.md).

The report binds normalized text, not a claim that a remote page is unchanged or professionally correct. Hosts that require replay retain the permitted snapshots behind the returned hashes. Scope, durable employee context, exact human review/resume and independent employee qualification are owned by the Research Analyst adoption.
