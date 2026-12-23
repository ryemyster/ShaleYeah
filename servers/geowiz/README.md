# @shaleyeah/server-geowiz

**Marcus Aurelius Geologicus** — Tier 1 geological analysis MCP server.

Tool server that measures well logs, describes maps, tables and feeds, and keeps reviewed findings, over the Model Context Protocol. It maintains HTTP transport sessions and enforces exact human grants for private finding saves. Used directly by an MCP client (stdio launch mode) or called by the Geologist ADK employee over HTTP. It measures LAS 1.2 and 2.0 files (Log ASCII Standard, the common text format for well logs), and describes [other formats](docs/FORMATS.md) without interpreting them. Anything else returns `unsupported_capability`; see the [support guide](../../docs/deployment-support.md) for current evidence and limits.

---

## I want to try this in Claude Desktop right now

Add to your Claude Desktop MCP config:

```json
{
  "mcpServers": {
    "geowiz": {
      "command": "pnpm",
      "args": ["--filter", "@shaleyeah/server-geowiz", "start"],
      "cwd": "/path/to/ShaleYeah",
      "env": {
        "GEOWIZ_MODEL_CONFIG_FILE": "/absolute/private/models.json",
        "GEOWIZ_SOURCE_CONFIG_FILE": "/absolute/private/sources.json",
        "GEOWIZ_SOURCE_AUDIT_FILE": "/absolute/private/source-audit.jsonl"
      }
    }
  }
}
```

Complete [private source setup](docs/DATA_SOURCES.md) before asking the tools to read data.
Restart Claude Desktop. You'll see domain tools, model discovery, source fetch/status and review preparation/status. Ask Claude: *"Use geowiz to assess the quality of this LAS file: /path/to/your.las"*

---

## I want to run it as an HTTP server

Follow [HTTP access setup](docs/HTTP_ACCESS.md) to build the package, create a
private operator policy/dedicated credential and start `pnpm start:http`.
The sample grants only the existing quality-control read tool. It binds to
loopback and records redacted access events before dispatch. An ordinary PORT
setting alone no longer supplies authority or opens a listener.

Verify it's up:

```bash
curl http://127.0.0.1:3001/health
# { "status": "ok", "server": "geowiz", "version": "1.0.0" }
```

Tool calls go through the MCP protocol (used by the geologist agent or any MCP client). To send a real task in natural language, use the geologist Tier 2 agent — see [`agents/geologist`](../../agents/geologist).

Startup/health need no model key. Real model-assisted tools need a separately
resolved provider credential from the [private profile](../../docs/model-providers.md). HTTP tool access requires configured credentials
and scopes; remote deployments inject their verified identity/audit adapters.
A healthy port does not prove source access, professional results or reviewed persistence.
Follow [DEPLOYMENT.md](docs/DEPLOYMENT.md) for build/state and qualification steps.
Private saves also require [verified qualification](../../evaluations/docs/qualification.md)
for the exact reviewed work. Missing or changed qualification blocks approval and
continuation even if employee-reported scores pass.

---

## I want to run the geologist agent against this server

Geologist uses the installed [Python MCP client](../../sdk/python/README.md)
with the launcher's dedicated private credential file. No-key controls prove
the protected connection and rejected anonymous/ungranted calls. Follow
[HTTP access setup](docs/HTTP_ACCESS.md) and the [independent reference proof](../../docs/reference-packages.md)
for clean builds, native offline providers, context and exact qualified review/resume.
Live/domain performance and other formats remain separate acceptance work.

→ See [`agents/geologist/README.md`](../../agents/geologist/README.md) for the full agent quick start.

---

## Tools

| Tool | Input formats | LLM call |
|------|--------------|----------|
| `analyze_formation` | Approved numeric LAS 1.2 or 2.0 | Optional review note from the configured model; measurements remain deterministic |
| `process_well_logs` | Approved LAS snapshot (`format`: `auto` or `las`) | No |
| `assess_quality` | Approved LAS snapshot (`dataType`: `las`); observed sample completeness, unknown accuracy | No |
| `review_dataset` | Approved map, table, database, feed, DLIS or WITSML log, or SEG-Y file ([formats](docs/FORMATS.md)); layers, fields, units, gaps and coverage, never an interpretation | No |
| `prepare_review`, `get_review_status` | Exact private review packet / scoped checkpoint | No model; human decision uses a separate operator interface |
| `save_finding` | Current exact packet/grant references | No model; authenticated human grant and transactional SQLite save |
| `get_model_profile` | Empty object | No — authenticated discovery without keys/references |
| `fetch_source` | Approved source ID | No — verified canonical provenance, no private paths |
| `get_source_status` | Approved source ID | No — real permission/byte/revision/freshness checks |

**Which files work, and where to find public ones:** see
[formats and public data](docs/FORMATS.md). Earlier versions listed tools for
documents and ARIES that could only refuse, or returned made-up demo
records. They were removed (#813), because a model that sees a tool will try to
call it. A format without a reviewed reader returns `unsupported_capability`.

File reads need a separate server-owned source grant and audit; see
[DATA_SOURCES.md](docs/DATA_SOURCES.md). Caller-supplied `outputPath` writes are
disabled. Model credentials, source-read permission and finding approval are
independent boundaries. See [LAS input review](docs/LAS_REVIEW.md) for measured
observations, supplied assumptions, unknown conclusions and research evidence.
These checks establish an initial open-source baseline, not field accuracy.

---

## Environment variables

| Variable | Required | Default | Purpose |
|----------|----------|---------|---------|
| `GEOWIZ_MODEL_CONFIG_FILE` | Model-backed stdio calls | None | Private model profile; [setup](../../docs/model-providers.md) |
| `GEOWIZ_CREDENTIAL_CONFIG_FILE` | No | None | Private [credential resolver](../../docs/credentials.md) for stdio; HTTP uses `credentialConfigFile` in its access JSON |
| `PORT` | No | — | HTTP requires configured access; omit for stdio (Claude Desktop) |
| `GEOWIZ_HTTP_CONFIG_FILE` | Local HTTP example | — | Private operator policy with credential/audit file references |

---

## Commands

```bash
pnpm build        # TypeScript compile
pnpm start:http   # configured local HTTP example, after build/private setup
pnpm test         # all test suites
pnpm type-check   # tsc --noEmit
pnpm lint         # Biome (explicit `any` is an error)
```

From the repository root, `pnpm maintainability` also checks this package's function
complexity against [`maintainability-baseline.json`](maintainability-baseline.json)
(4 existing entries, limit 15) and looks for new copy-paste. See the
[maintainability gate](../../docs/ci.md#maintainability-gate).

---

## Documentation

| Doc | Who it's for |
|-----|-------------|
| [HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md) | New to the project — plain-language + technical lifecycle |
| [ARCHITECTURE.md](docs/ARCHITECTURE.md) | Tool inventory, data flow, LLM call locations |
| [INTEGRATION.md](docs/INTEGRATION.md) | Calling geowiz tools from an agent or MCP client |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Local transport/setup, storage and qualified deployment limits |
| [LOCAL_TESTING.md](docs/LOCAL_TESTING.md) | Running locally, testing tools directly |
| [DEVELOPMENT.md](docs/DEVELOPMENT.md) | Adding tools, LLM wiring pattern, TDD checklist |

Launcher credential checks test shared files and symbolic links separately. Each
process has a ten-second startup limit and must exit with refusal, keep the token
out of logs, and open no HTTP listener. The startup limit bounds the fixture;
production credential/access policy is unchanged.

## Follow employee tool execution

The private HTTP launcher accepts optional `eventConfigFile` pointing to an owned
private settings file. Geowiz records bound starts and validated completions
through SDK `events`; configured clients must send matching native correlation
metadata. [Employee events](../../docs/employee-events.md) shows setup and the
actual two-provider reference trace. Ingress/source authorization audit stays
required independently; neither a trace ID nor a model approval grants rights.
