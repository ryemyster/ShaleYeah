# Risk Analysis MCP backend
Risk Analysis checks declared joint downside scenarios against an operator's risk policy. It is an independent TypeScript MCP (Model Context Protocol) server, paired with the [Risk Analyst employee](../../agents/risk-analyst/README.md).

It reads three exact operator JSON exports, and any [table of past events](docs/PUBLIC_DATA.md) that supports the register, calculates loss summaries and dependence from complete joint states, preserves policy blockers and enforces enrolled human review before a private record. The calculator needs no model key. Professional calibration and consequential decisions remain human owned.

## Build and verify
From this directory with the locked workspace dependencies:
```sh
pnpm build
pnpm type-check
pnpm lint
pnpm test
```
The suite starts local fixture listeners and uses the separately installed Risk Analyst runtime. Follow [local testing](docs/LOCAL_TESTING.md) to install it first. Tests cover current sources, arithmetic, policy, actual native output, independent clients and protected human review.

## Configure sources and authority
Set `RISK_ANALYSIS_CONFIG_FILE` to an owner-only private binding with the task, [connector configuration](docs/INPUTS.md#name-the-three-files) with the three files and the current grant, scanner references, audit path and review policy. See [input contract](docs/INPUTS.md) and [integration](docs/INTEGRATION.md). Starting without a binding exposes no analysis tools.

`pnpm start` runs compiled stdio. The explicit loopback HTTP example uses `RISK_ANALYSIS_HTTP_CONFIG_FILE` and `node examples/local-http.mjs`; it additionally requires a private access-token file and event configuration. Setting a port alone grants no access.

## Tools
| Tool | Purpose |
| --- | --- |
| `read_risk_inputs` | Read each risk with its severity, owner, consequence and mitigation, the limits of the policy, the models, past events and exact source identities |
| `read_risk_source` | Read bounded source detail |
| `get_context_source_metadata` | Revalidate source access without returning text |
| `compare_risk_scenarios` | Calculate one, several or all declared models: the losses, each limit beside its value, the chances, which risks happen together, and what separates the models. [Rounded, in words](docs/INPUTS.md#what-the-tools-show) |
| `draft_risk` | Derive canonical unreviewed work and risk packet, with every value as calculated |
| `prepare_review` | Persist the exact proposed review revision |
| `get_review_status` | Read its durable scoped checkpoint |
| `record_risk_assessment` | Record the currently qualified and approved private appraisal once |

Human inspection and decisions are separate API/CLI operations. An owner's [policy](docs/AUTONOMY.md) may approve routine appraisals; it is off by default. The employee cannot approve, relax policy, choose a write path, certify compliance or commit capital. See [architecture](docs/ARCHITECTURE.md), [method](docs/HOW_IT_WORKS.md) and [deployment](docs/DEPLOYMENT.md).
