# Integration — Geologist ADK Agent

Geowiz HTTP requires configured identity/scopes and a dedicated credential.
Follow [backend access setup](../../../servers/geowiz/docs/HTTP_ACCESS.md), then
point `GEOWIZ_MCP_ACCESS_TOKEN_FILE` at that launcher's private credential file.
The installed [Python MCP client](../../../sdk/python/README.md) handles the
connection; model-provider keys cannot substitute for tool authority.

Integrate with Geologist through the ADK project in `agents/geologist`.

## Local ADK Invocation

```bash
cd agents/geologist
GEOWIZ_MCP_URL=http://127.0.0.1:3001/mcp \
  GEOWIZ_MCP_ACCESS_TOKEN_FILE="$HOME/.config/shaleyeah/geowiz/credential" agents-cli run \
  "Use process_geowiz_well_logs on sample.las and list the curves, units and coverage"
```

## Backend Contract

The agent calls the Geowiz-compatible MCP backend configured by `GEOWIZ_MCP_URL`.

| Backend tool | Agent wrapper |
|--------------|---------------|
| `analyze_formation` | `analyze_geowiz_formation` |
| `assess_quality` | `assess_geowiz_quality` |
| `process_well_logs` | `process_geowiz_well_logs` |
| `review_dataset` | `review_geowiz_dataset` |
| `draft_finding` | `draft_geowiz_finding`, `prepare_geowiz_review` |
| `prepare_review` | `prepare_geowiz_review` |
| `get_review_status` | `get_geowiz_review_status` |
| `save_finding` | `save_geowiz_finding` with ADK confirmation |

A compatible backend needs these tools, `get_model_profile` for analysis, and `get_context_source_metadata` if tasks
name their sources.

## Orchestrator Boundary

Future orchestration should call the ADK agent as a standalone unit. Keep task routing, fleet learning loops, and deployment control plane work outside this package unless an issue explicitly scopes it here.

## Server Integration

Claude Desktop and other MCP clients can connect directly to `servers/geowiz` for Tier 1 tool access. The Tier 2 Geologist behavior remains in ADK and uses the same backend URL.
