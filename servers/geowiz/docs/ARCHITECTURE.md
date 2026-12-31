# Architecture — @shaleyeah/server-geowiz

## Role

Tier 1 MCP tool server. Exposes three LAS well-log tools, one tool that describes other files, model-profile discovery, three source tools, and the tools that draft, review and save a finding over the MCP protocol. Has no knowledge of the agent layer — it only handles tool calls.

## Tool inventory

Only formation analysis uses a model. A successful call does not certify professional quality;
a qualified geologist still reviews the work.

Only LAS 1.2 and 2.0 is measured. Maps, tables, databases, feeds, other logs and seismic are described, and the readers
for them live in `@shaleyeah/connectors`, not here. Any other format returns
`unsupported_capability`. [Formats and public data](FORMATS.md) has the decision for each.

| Tool | Model use |
| --- | --- |
| `analyze_formation` | Deterministic LAS review; optional annotation from the configured model |
| `fetch_source`, `get_source_status`, `get_context_source_metadata` | Verified source provenance, health and current rights without model calls |
| `get_model_profile` | Public binding discovery without secret references |
| `process_well_logs` | Per-curve LAS observations, paged; no model call |
| `assess_quality` | Actual LAS completeness; accuracy/confidence unmeasured |
| `review_dataset` | Layers, fields, units, gaps and coverage of a map, table, database, feed, DLIS or WITSML log, or SEG-Y file; no model call |
| `draft_finding` | Work for a finding in the caller's words: evidence, own measurements, gaps; no model call |
| `prepare_review`, `get_review_status` | Immutable private packet / authenticated durable checkpoint |
| `save_finding` | Exact human grant; transactional private SQLite finding/outcome/audit |

## Local tools (src/tools/)

Private to this package — not re-exported, not part of the public API.

| File | Purpose |
|------|---------|
| `las-parse.ts` | Synchronous LAS 1.2 and 2.0 parser used by the inline formation analysis path |
| `las-review.ts` | Source-hashed observations, explicit density assumptions, nullable conclusions and review revision |

## The rest of the source (src/)

| File | Purpose |
|------|---------|
| `index.ts` | The server and its LAS tools |
| `configuration.ts` | Opens the operator's private file with the shared `openLocalBinding`, and lists the installed transports and formats |
| `geology-service.ts` | Reads the task's sources, measures them and writes the work for a finding |
| `employee-tools.ts` | The tools for drafting, sources and review, on the shared helpers |
| `review-workflow.ts` | What is particular to Geowiz's review: it writes the work again and compares |
| `source-tools.ts`, `dataset-review.ts` | Wrap the LAS tools and the description of other formats |
| `formation-synthesis.ts` | The optional note from a model, apart from measurements |

## Data flow

The ADK employee calls MCP over the installed Python client; it does not import
server implementation functions. Before model-backed analysis it discovers and
checks the backend's public effective profile. The HTTP ingress supplies the
verified customer/employee and scopes. The synthesis boundary checks ownership,
fetches an independently permitted LAS snapshot, performs curve checks, and invokes its private native SDK runtime.
Structured output is validated and returned with provider/model revisions.
After a model outage, a slow note or an invalid one, `synthesis.status` says so. The measurements are complete all the
same. Missing runtime configuration leaves annotation unconfigured;
ownership, credential and cancellation failures remain errors. The configured
employee pair still requires and verifies its selected synthesis binding.

The injected runtime is captured in each server's tool template before the SDK
factory constructs/registers capabilities. Each analysis gets a fresh bounded
synthesis budget; no global key or vendor default is consulted. Nonmodel tools
remain usable without a model key. [Provider setup](../../../docs/model-providers.md)
explains the contract and limits; [HTTP access](HTTP_ACCESS.md) explains authority.

The [LAS review contract](LAS_REVIEW.md) distinguishes observed curves, supplied
calculation assumptions and unknown geological conclusions. Package-local
parsers for other formats remain outside this reference qualification.

`src/source-tools.ts` centralizes read-only file tool enforcement. `src/configuration.ts` opens one private file
for the task, sources and review; hosts for several operators construct the service with their own current grants. The connector
checks exact customer/asset/task/revision/employee/subject, rights/scopes,
source hash/revision, freshness and units before credential resolution, reads
and publication. It requires durable audit acknowledgment and rechecks revocation.
Parsers consume a private copy of verified bytes. MCP output provenance uses
`sourceArtifact`. Domain helpers called directly are not secured APIs.

The primary employee mode remains **Stand-alone Agent with Progressive Disclosure
(Skills)**; this is deterministic tool/data enforcement. Human geologists must
review interpretation and independently approve persistence; read grants do not
approve findings. A source in a format that is not installed is refused at startup. A review of a binary file keeps its size and hash instead
of its text. See [source setup](DATA_SOURCES.md).

## Dependencies

The [extraction proof](../../../docs/reference-packages.md) compiles package-owned
source against explicit helper archives and runs installed consumers. Runtime
distribution is built code plus launch/review entrypoints; the separate image adds
the framework-neutral qualification verifier, not the agent. Actor-specific
mounts and authenticated loopback MCP retain the source/review/receipt boundaries.
Required CI records exact image/lock/code hashes and fails on missing Docker.

The [review adapter](HUMAN_REVIEW.md) is deterministic supervision outside model
reasoning. It verifies actual source snapshots and current operator policy,
enforces immutable product revisions and binds human decisions to a packet
digest. Human inspect/decide are host APIs plus a restricted OS operator CLI,
not employee MCP tools. Direct MCP saves use the same backend gate. The
trusted qualification adapter invokes the installed framework-neutral evaluation
verifier through a bounded, key-free child process, with exact packet/work/receipt
binding on approval and continuation. Its private settings are operator-owned;
ordinary review gates or employee-reported scores cannot disable this check.
Node's built-in SQLite supplies one local
transaction for finding, audit and durable consumed outcome. This adds no
mandatory cloud/database service and promises no external-write atomicity.

```
@shaleyeah/server-geowiz
  ├── @shaleyeah/connectors (scoped source runtime, private snapshots)
  ├── @shaleyeah/contracts  (portable employee/source records)
  ├── @shaleyeah/sdk      (MCPServer, configured model runtime, domain types)
  └── zod                  (tool input schemas)
```

---

## See also

- [README](../README.md) — quick start, Claude Desktop config, tool table
- [HOW_IT_WORKS.md](HOW_IT_WORKS.md) — plain-language + technical lifecycle
- [INTEGRATION.md](INTEGRATION.md) — calling geowiz tools from an agent or MCP client
- [DEPLOYMENT.md](DEPLOYMENT.md) — stdio vs HTTP, Docker, Kong, production checklist
- [LOCAL_TESTING.md](LOCAL_TESTING.md) — running locally, testing tools directly
- [DEVELOPMENT.md](DEVELOPMENT.md) — adding tools, LLM wiring pattern, TDD checklist

## Correlated tool observations

The server factory forwards trusted `events` to SDK dispatch. The local launcher
loads optional private `eventConfigFile`, registers its dedicated access token as
a sensitive literal, and uses `bindMCPEvents` to compare client metadata with the
trusted task and verified principal. Starts precede dispatch; failed handlers or
invalid successful outputs cannot log success.
[Event boundaries](../../../docs/employee-events.md) preserve existing source
grants, domain logic and separate mandatory access/source audit.

Geowiz owns its candidate schema, source adapter, scopes and private-save action.
Its review facade now uses the SDK durable review core and installed qualification
launcher. The source private-file reader shares the SDK bounded owner-only
implementation. Existing Geowiz stored packets and review behavior remain intact.
