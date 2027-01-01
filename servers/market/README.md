# @shaleyeah/server-market

Market is a Model Context Protocol (MCP) tool backend. It compares dated commodity prices for one assigned task: a benchmark, the operator's realized price and, if wanted, what a government published as the average of a region. It adds the operator's own price scenarios and prepares a private packet for human review. Missing or stale values stay unavailable.

The [Market Analyst](../../agents/market-analyst/README.md) is the employee that uses it. Any MCP client can.

## Start locally

Install the workspace dependencies using [Getting Started](../../docs/GETTING_STARTED.md). From this package:

```sh
pnpm build
pnpm start
```

The default transport is standard input/output (stdio). Without `MARKET_CONFIG_FILE` the server starts and offers no tools, because it has no task.

## Tools

| Tool | What it does |
| --- | --- |
| `read_market_inputs` | Shows what is compared: the product, the region, the periods, and what each series is, with the same results as `calculate_market_scenarios` |
| `read_market_source` | Reads a page of one exact source |
| `get_context_source_metadata` | Checks again who may read or export a source |
| `calculate_market_scenarios` | Says for each period and on average how much less or more the operator was paid, what others in the region got, and what each scenario gives |
| `draft_market_scenario` | Adds the employee's interpretation, and returns the canonical unreviewed work |
| `prepare_review` | Stores one exact revision for the human reviewer |
| `get_review_status` | Shows where a review stands |
| `record_market_scenarios` | Records the exact approved packet, once |

No tool can approve. The commercial owner decides with a command, or writes a [policy](docs/AUTONOMY.md) for routine packets. Recording gives no authority to trade, sign, bid or commit capital.

## Host configuration

The process reads environment variables. It does not load an `.env` file by itself.

| Variable | Purpose |
| --- | --- |
| `MARKET_CONFIG_FILE` | Absolute path of the [private binding](docs/EMPLOYEE_WORKFLOW.md): task, sources, grant, storage, audit and review |
| `MARKET_HTTP_CONFIG_FILE` | For the protected [HTTP launcher](docs/DEPLOYMENT.md#protected-http) |
| `MARKET_IMPORT_FILE`, `MARKET_CREDENTIAL_CONFIG_FILE` | For the [import of published prices](docs/PUBLIC_DATA.md) |

HTTP needs explicit identity, scope and audit configuration from the [shared SDK](../../sdk/docs/http-access.md). Setting `PORT` alone gives nobody access.

## Read more

- [Task, sources and review](docs/EMPLOYEE_WORKFLOW.md)
- [Import published prices](docs/PUBLIC_DATA.md)
- [Let a policy approve routine packets](docs/AUTONOMY.md)
- [Architecture](docs/ARCHITECTURE.md), [deployment](docs/DEPLOYMENT.md), [local tests](docs/LOCAL_TESTING.md) and [development](docs/DEVELOPMENT.md)

Human reviewers own source rights and commercial suitability. The price and approval fixtures are fictional. They are no professional acceptance and no claim of a production deployment.
