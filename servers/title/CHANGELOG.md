# Changelog — @shaleyeah/server-title

## [Unreleased]

- #1221: the import of a published table and its description come from the SDK. No behavior changes.

- #1197: add a container image, with a check that runs it beside the Title Analyst's.
  - The review and the HTTP start use the shared `DraftedReviewWorkflow` and `serveLocalHttp`. No setting changes.
  - The packaging check is a shared script of the repository. `scripts/build.mjs` and `test:extraction` are gone; the check deletes earlier builds itself.

- #1120: the documents and `.env.example` name the import settings, published owners and policies.

- #1083: a result lists its sources once, in `sourceArtifacts`. The second copy of the main one, `sourceArtifact`, is left only where one source was read. Schemas that nothing else used are no longer exported, and `test:coverage`, which only called `test`, is gone.

- #892: an owner's policy may approve `record_title_packet`, through the optional `review.autonomy` of the private binding. Without it, a person approves everything. A packet that asks the reviewer something is never covered. [How to set it up](docs/AUTONOMY.md).

- #889: a review may name the employee's own remembered findings; those of another employee are refused. `examples/review.mjs` is the SDK's shared review command, with `outcomes` and plain-text reasons.

- #888: a packet can be submitted from any question of a conversation, also after a skill was loaded. Before, the review refused such a context. `examine_ownership`, `trace_chain_of_title`, `check_burdens` and `analyze_lease` also return `parties`, `depthBands` and `publicRecordRefs`, and the chain comes with `chainIsComplete: "unknown"` and what that means. `read_title_instrument` returns only the source of the section, in `sourceArtifact`; `sourceArtifacts` is gone from it.

- #886, breaking: `draft_title_packet` takes a `title` and `observations` with quoted words instead of a complete proposal. The server finds each quote, and a refusal says which one is wrong. `prepare_title_review` is now `prepare_review` and `title_review_status` is `get_review_status`, as in the other servers. A refused tool returns `success: false` with a `blocker` instead of failing.

- #885: add `import-public-data`, which fetches a published table of owners live, for example of an offshore lease from BOEM. `read_title_inputs` shows it as `publicRecords`. It changes no share and closes no gap. Rows that an agency lists twice count once.

- #884, breaking: read every source through the shared connector runtime. The private binding is version 0.2.0: `connectorConfiguration` replaces `sources` and `sourceGrant`. [How to name the files](docs/INPUTS.md#name-the-three-files). Delete the snapshot hook `createTitleSnapshotHook`, which no launcher used.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #685: Bind exact examination/instrument/policy sources to cited ownership and
  exception packets. Reuse installed native models, private context, review
  supervision and qualification; freeze provisional Fraction/citation/scope and
  authority controls. Add generic/external/source/archive/wheel CI checks.
  Exercise actual stdio reads and drafting after removing development dependencies;
  a plain JavaScript client also checks source revocation.
  Keep the native fixture within its fixed context allocation through progressive
  source disclosure; preserve direct view-tool tests and exact review gates.
  Delete source-less guessing/shim exports, global wrappers/default models and
  obsolete shape-only eval paths. Private recording grants no title clearance
  or professional acceptance.


### Added

- **Step A: Tier 1 server modularization** (#372) — Split monolithic `src/index.ts` (single `examine_title` tool) into four focused domain modules under `src/tools/`:
  - `ownership.ts` — WI/NRI calculations, `calculateNRI()`, `deriveOwnershipBreakdown()`, `synthesizeOwnershipWithLLM()`
  - `lease-analysis.ts` — lease term parsing, `parseLeaseTermMonths()`, `deriveLeaseAnalysis()`, `synthesizeLeaseAnalysisWithLLM()`
  - `burden-check.ts` — ORRI/encumbrance identification, `calculateTotalBurden()`, `deriveBurdenAssessment()`, `synthesizeBurdenCheckWithLLM()`
  - `chain-of-title.ts` — conveyance chain validation, `assessChainRisk()`, `deriveChainOfTitle()`, `synthesizeChainOfTitleWithLLM()`

- **Four MCP tools** replace the single `examine_title`: `examine_ownership`, `analyze_lease`, `check_burdens`, `trace_chain_of_title`
- `tests/tools.test.ts` — 22 tests covering domain math and parsing (NRI formula, lease term parsing, burden totals, chain risk scoring)

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/title.ts`
