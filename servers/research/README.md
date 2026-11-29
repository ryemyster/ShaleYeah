# Research MCP Server

The Research server collects source excerpts for market and competitor questions. Each finding carries its actual source URL, source dates, normalized-text hash and UTF-8 quote location. Model interpretation stays separate and unverified.

## Run

From this package, after the workspace dependencies are installed:

```sh
pnpm build
pnpm start
```

The compiled server uses the shared SDK's MCP transport. For stdio, leave `PORT` unset. HTTP hosts must supply the SDK's access policy and credentials; see [integration](docs/INTEGRATION.md).

## Tools

| Tool | Result |
| --- | --- |
| `conduct_market_research` | Quoted findings, source metadata, coverage gaps and proposed interpretation |
| `analyze_competition` | The same evidence packet plus source-reported activity for named competitors; unsupported strategy and threat remain null |

Supply permitted source URLs in `sources`. Omit it to use the EIA weekly petroleum and Baker Hughes rig-count landing pages; supply an empty array to request no collection. A URL or keyword mention establishes no market fact by itself.

Set `asOf` to an ISO timestamp and `maxSourceAgeDays` to the freshness limit appropriate for the question. Unknown publication dates and an unspecified freshness policy appear as gaps. Retrieval time records when content was collected; it is distinct from publication time.

## Read the result

- `ready_for_review`: returned quotes passed the declared evidence checks.
- `partial`: some quotes are usable, with visible coverage or date gaps.
- `deferred`: no supported findings are available, including unavailable or invalid model interpretation.

`source_reported` means the quoted text appeared in the captured snapshot. A human still checks its relevance, accuracy and applicability. Interpretation and disagreements are unverified proposals. Confidence is null; the tool generates no price forecasts or generic market trends.

Every result retains `reviewStatus: "unreviewed"`, `professionalAcceptance: false` and `memoryPromotionAllowed: false`. Optional `outputPath` writes an unreviewed JSON report; new files are created with owner-only permissions.

## Configuration and checks

The default interpretation path uses shared `callLLM` and `ANTHROPIC_API_KEY`. Missing credentials or provider failure produce an explicit gap. Trusted hosts can supply collection and model callbacks through `createResearchTemplate`; tool arguments cannot select those callbacks or credentials.

```sh
pnpm test
pnpm lint
pnpm type-check
pnpm build
```

Tests use synthetic source records and offline transport/provider fixtures. See [how it works](docs/HOW_IT_WORKS.md), [development](docs/DEVELOPMENT.md), [local testing](docs/LOCAL_TESTING.md) and [deployment](docs/DEPLOYMENT.md).
