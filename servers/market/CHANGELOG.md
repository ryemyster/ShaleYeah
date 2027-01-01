# Changelog — @shaleyeah/server-market

## [Unreleased]

- #1182, breaking: `read_market_inputs` and `calculate_market_scenarios` return names and words (`src/shown-market.ts`). In rehearsals a model read negative differences the wrong way round, and made up an average price in nine of ten answers, because no result had one. The draft, and so the packet for the review, still holds every exact value.
  - `read_market_inputs` has the results too, beside what each series is. Answers stopped there and said that no price was supplied.
  - Each period is one sentence: "the operator was paid 58.90, 5.30 less than the benchmark". Prices are rounded there.
  - New: the average price of the operator, if no price is missing.
  - What others in the region were paid is a sentence, with the periods that have no published average.
  - A scenario says what it assumes, and how that compares with the measured average.
  - What nobody knows is a whole sentence: why the prices differ, which scenario is likely, what another price would give, and whether to hedge, sell or buy.
  - `reviewStatus` and `commercialAuthority` are only in the draft. In a result for reading, a model took them for an answer: "No, because commercialAuthority is false".

- #1122: the pages link the approval policies and describe the shared review and checks.

- #1085, breaking: a result lists its sources once, in `sourceArtifacts`; the second copy of the price series in `sourceArtifact` is gone. The package no longer exports `loadMarketBinding` from its entry or the types that nothing used. The package and container checks are the shared ones, and the scripts `test:coverage`, which measured nothing, and `test:extraction` are gone.

- #912: an owner's policy can approve routine private packets, with limits on prices and differentials. It is off by default, and it approves no price deck. [How to set it up](docs/AUTONOMY.md).

- #909: `examples/review.mjs` is the SDK's shared review command, with `outcomes` and plain-text reasons.

- #908: a packet can be submitted from any question of a conversation, also after a skill was loaded. The review uses the SDK's shared workflow. A context may name the employee's own remembered findings; those of another employee are refused.

- #908: the comparison with a regional average says how far the region is from the benchmark (`regionMinusBenchmark`) and how far the operator is from the region (`operatorMinusRegion`). Before, it had one number called `differential`, and a model in a rehearsal took it for the other one.

- #906, breaking: `draft_market_scenario` takes a `title`, a `summary` and `limitations` instead of a complete proposal. Market takes the series and the scenarios from the mandate. `prepare_market_review` is now `prepare_review` and `market_review_status` is `get_review_status`, as in the other servers. A refused tool returns `success: false` with a `blocker` instead of failing. The tools and the HTTP launcher use the SDK's shared code.

- #905: `import-public-data` fetches EIA price series live through the shared connector runtime and writes one private file. [How to use it](docs/PUBLIC_DATA.md).
  - A task takes up to 13 such files next to its three own. They cannot hold the operator's realized price, which stays required.
  - The mandate can name `regionalSeriesId`, the average that producers of a region were paid. Its differential stands beside the operator's.
  - The mandate can name `heatContentSeriesId`, a published heat content for gas prices that have none of their own. The packet says when it was used.
  - Breaking: removed `analyze_market_conditions` and `competitive_analysis`, with `EIA_API_KEY`, `MARKET_SOURCE_FILE`, `MARKET_MAX_OBSERVATION_AGE_SECONDS` and `modelConfigFile`. They read their sources past the grant and the audit. The server calls no model any more.

- #904, breaking: the task's sources are read through the shared connector runtime, and the private binding is opened by `openLocalBinding` of the SDK. The binding has version `0.2.0`: `connectorConfiguration` replaces `sources` and `sourceGrant`. [How to move](docs/EMPLOYEE_WORKFLOW.md#name-the-three-files). A file of version 0.1.0 is refused.
  - The SDK's `TaskSourceService` checks the task, the exact revision, the age and the rights. A source outside the task is refused with `source_not_supplied`; before, it was `source_binding_mismatch`.
  - The three source references may change while the server runs, as in the other servers.
  - Removed: `createMarketSnapshotHook`, which no launcher used, and the server's own copies of the grant, hash and audit checks.

- #866: the injected `llm` option has its own type, `MarketModelRequest`, because the SDK no longer has `LLMCallOptions`. Nothing changes for callers.

- #1039: the README and `.env.example` no longer list `DATA_PATH`, which nothing reads.

- #816: the content guard accepts a shared SDK model profile without a credential (a model server on the same machine). Checks for configured keys are unchanged.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.
- #684: Add exact source-bound scenario calculations, freshness/unit/region gates,
  current private operator exports, source hooks, durable separate human review,
  installed qualification and idempotent recording across restart. Keep advisory
  queries while replacing their implicit model client with configured shared
  synthesis and owner/configuration checks. Add generic/external/native controls,
  package-local compiler settings, production archive exports and independent
  source/wheel/container qualification. No trading, contract, bid or capital
  authority is supplied; initial fixtures do not establish professional acceptance.


### Changed

- Preserve dated, unit-checked EIA observations or explicit unavailability;
  retain partial success, zero/negative prices and observation/retrieval separation.
  Cache entries are private to current credentials and survive unrelated older
  in-flight requests without being overwritten or cleared. Private volatile key
  handles replace credential digests; clearing invalidates in-flight work even
  when the key stays the same. (#708)
- Read competitor observations and explicit reviewed assumptions from an owned
  private host source file. Strict advisory model output cannot write factual
  metric fields or grant commercial authority; changed/denied sources invalidate
  prior interpretation. (#708)
- Delete name-length production/cost/share estimates, fixed-price and narrative
  fallbacks, unsupported forecasts/volatility/confidence, and tests requiring
  those fabricated values. Keep the two public tool names and shared `callLLM`
  wiring. Package-local offline behavioral tests enforce 90% line coverage. (#708)
- Explicit advisory exports create new private files and reject existing paths
  and symlinks. Update source, setup, integration and support documentation. (#708)

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/market.ts`
