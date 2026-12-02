# Research MCP

Research MCP prepares reproducible source packets for a human research owner. It validates what permitted sources report, exact quotations, dates, question coverage, duplicates and known disagreements. The Python Research Analyst supplies reasoning and tool selection; this backend supplies executable evidence and review gates.

Architecture: **Stand-alone Agent with Progressive Disclosure (Skills)**, supported by installed deterministic source and private review components. Exact quotations establish source reporting, not independently verified field conditions or professional acceptance.

## Run

```sh
pnpm install --frozen-lockfile
pnpm build
RESEARCH_CONFIG_FILE=/absolute/private/research.json pnpm start
```

The default entry point uses stdio. An unconfigured instance exposes no research action. The private binding selects the exact task, three JSON source files (plan, corpus, policy), source grants, content guard inputs and enrolled reviewer. Files must be owner-only regular files with matching SourceArtifact hashes. Hosted operators can inject equivalent current authorities through `ResearchPacketService` and the normalized snapshot hook. See [inputs](docs/INPUTS.md) and [integration](docs/INTEGRATION.md).

## Tools

| Tool | Purpose |
| --- | --- |
| `read_research_inputs` | Discover current questions, source metadata and policy |
| `read_research_source` / `read_research_evidence` | Read bounded exact exports or decoded sections |
| `cite_research_evidence` | Resolve UTF-8 quote bytes and section hash; choose repeated occurrence explicitly |
| `get_context_source_metadata` | Recheck current source read/export rights |
| `conduct_market_research` / `analyze_competition` | Inspect coverage for the declared research purpose |
| `draft_research_packet` | Validate proposed findings and unverified interpretation; retain gaps and disagreements |
| `prepare_research_review` / `research_review_status` | Bind or resume exact private human review |
| `record_research_packet` | Record the exact currently qualified human-approved packet idempotently |

Tools accept references, not arbitrary URLs, files, output paths or credentials. Separate human inspection and decision commands live in `examples/review.mjs`; the model cannot approve. Unknown dates remain visible; missing/stale/future required sources block readiness. Private recording grants no investment, capital, legal/reserves, professional, publication or memory authority.

## Verify

For host-selected HTML capture, the exported `fetchUrl` and `stripHtmlTags`
utilities produce plaintext. The parser moves forward through markup, respects
quoted attributes and omits excluded container content and incomplete markup
tails. Collection retains separate 1 MiB response and 64 KiB normalized-text
limits. See [how it works](docs/HOW_IT_WORKS.md) for the collection boundary.

```sh
pnpm type-check
pnpm lint
pnpm test
pnpm test:extraction
```

Tests use synthetic operator files and offline snapshots, actual native Google/compatible-provider responses and a separate real MCP process. The test-only stdio adapter does not qualify deployed HTTP policy. Source/wheel/archive isolation is distinct from deployment. Paid vendors, real operator data and professional truth remain unverified. [Architecture](docs/ARCHITECTURE.md) and [local testing](docs/LOCAL_TESTING.md) describe the boundaries.


The private HTTP example maps current research and competition queries to
`research:read`, review preparation/status to `research:review`, and private
recording to `research:record`. Its policy r2 uses the actual public tool names;
[local checks](docs/LOCAL_TESTING.md) describe the registry/map conformance test
and its transport-evidence limit. Environment samples name the current private
binding files; the deterministic backend does not require a server model key.
