# Legal MCP backend

Legal validates source-cited requirement/exception memos for an enrolled human reviewer. It is an independent TypeScript MCP (Model Context Protocol) server paired with the [Legal Analyst employee](../../agents/legal-analyst/README.md).

It reads three exact operator JSON exports, and further files of documents such as federal regulations, validates citations and declared applicability, preserves missing inputs/conflicts and enforces review before a private advisory record. The backend needs no model key. The employee proposes the analysis; legal interpretation and consequential decisions remain human owned.

## Build and verify

From this directory with locked workspace dependencies:

```sh
pnpm build
pnpm type-check
pnpm lint
pnpm test
```

Tests exercise actual operator files, source permissions, Unicode citations, dates/scope, review/restart/replay/revocation, a separate human CLI and a generic stdio MCP client. See [local testing](docs/LOCAL_TESTING.md).

## Configure and run

Set `LEGAL_CONFIG_FILE` to an owner-only private binding with the task, a [connector configuration](docs/INPUTS.md#name-the-three-files) that names the three files and the current grant, secret-scanner references, private audit path and review policy. See [inputs](docs/INPUTS.md) and [integration](docs/INTEGRATION.md). [Import federal regulations](docs/PUBLIC_DATA.md) fetches their exact text and dates.

`pnpm start` runs the compiled stdio entry. Starting without a binding exposes no analysis tools. An HTTP host must explicitly configure the installed SDK's identity/scope, credential and audit boundaries; setting a port alone grants no access.

## Tools

| Tool | Purpose |
| --- | --- |
| `read_legal_inputs` | Read the questions, the words of each section, whether it applies and since when, and declared conflicts |
| `read_legal_source` | Read a bounded exact JSON source export |
| `read_legal_provision` | Read one section, such as a long one, and whether it applies |
| `cite_legal_source` | Find quoted words, and compute their position and hash |
| `get_context_source_metadata` | Revalidate read/export rights without returning text |
| `compare_legal_sources` | Set sections side by side. Without a selection, those in a declared conflict |
| `draft_legal_memo` | Take issues with quoted words, find every quote, check what applies and derive canonical unreviewed work |
| `prepare_review` | Persist an exact private memo/work/context/evaluation revision |
| `get_review_status` | Read its current scoped checkpoint |
| `record_legal_memo` | Record the currently qualified and approved private memo once |

Human inspection and decisions are separate API/CLI operations. An owner's [policy](docs/AUTONOMY.md) may approve routine memos; it is off by default, and a memo that asks the reviewer something always waits for a person. Recording grants no legal clearance, professional certification, contract/redline approval, signature, filing, waiver, settlement or capital authority. See [architecture](docs/ARCHITECTURE.md), [method](docs/HOW_IT_WORKS.md) and [deployment](docs/DEPLOYMENT.md).
