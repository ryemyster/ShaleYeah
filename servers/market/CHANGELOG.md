# Changelog — @shaleyeah/server-market

## [Unreleased]

- #904, breaking: the task's sources are read through the shared connector runtime, and the private binding is opened by `openLocalBinding` of the SDK. The binding has version `0.2.0`: `connectorConfiguration` replaces `sources` and `sourceGrant`. [How to move](docs/EMPLOYEE_WORKFLOW.md#name-the-three-files). A file of version 0.1.0 is refused.
  - The SDK's `TaskSourceService` checks the task, the exact revision, the age and the rights. A source outside the task is refused with `source_not_supplied`; before, it was `source_binding_mismatch`.
  - The key files of `modelConfigFile` have to be in `sensitiveFiles`. Before, they were added without a word.
  - The three source references may change while the server runs, as in the other servers.
  - Removed: `createMarketSnapshotHook`, which no launcher used, and the server's own copies of the grant, hash and audit checks.
  - The two advisory queries still read their own file and EIA directly. #905 decides about them.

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
