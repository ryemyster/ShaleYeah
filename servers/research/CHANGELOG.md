# Changelog — @shaleyeah/server-research

## [Unreleased]

- #1371: the tests write their task ID out, in place of reading it from a file, so that the security scan no longer takes a request to the test's own server for a leak. Nothing in the server changes.

- #1186: tool results say in words what a small model misread in a rehearsal. `read_research_inputs` shows how each section begins (`firstWords`), so that a document can be found by what it is about and not only by its ID. It no longer returns `reviewStatus`: "unreviewed" was taken for a packet that had been submitted. `check_research_coverage` says whether a required document is missing (`statusMeaning`), what each gap means and whether the document is there (`meaning`, `supplied`), names the documents that no question requires with their sections, and says that it holds no words of a document.

- #1089: **removed for other clients of Research:** `conduct_market_research` and `analyze_competition`, which returned the same as `read_research_inputs`. Use `check_research_coverage`. The web page collector (`dist/collection.js`, `fetchUrl`, `stripHtmlTags`, `validSourceUrl`) is gone too: it opened any address without the checks of the connector runtime, and no source used what it returned. Also gone are exports that nobody used, the package's own build script, the second run of the package check (`test:extraction`) and the plain JavaScript client test that the installed package check repeats. The package and container checks are the shared ones.

- #952: an owner's policy may approve routine private packets, with limits, a daily maximum, a stop switch and an undo. Off by default. A packet with a disagreement, a gap in the coverage or an interpretation always waits for a person. See `docs/AUTONOMY.md`.

- #948: `check_research_coverage` gives for each question its required documents with their age in days, and says what it does not show: `sourcesAgree` is always `unknown`.

- #946: **breaking for other clients of Research.** `draft_research_packet` takes `summary`, `findings` with quoted words and `interpretation`, and no longer a finished proposal with byte positions and hashes. `prepare_research_review` and `research_review_status` are `prepare_review` and `get_review_status`, as in the other servers. A refused tool returns `success: false` with a `blocker` and its code, and no longer throws. A refused draft names the finding that is meant, and the questions or documents that exist.

- #945: import rules and notices of the Federal Register live, with `node dist/import-publications.js`. They become documents that a packet can quote.

- #944: read every source through the shared connector runtime. **Breaking for operators:** the private binding has version 0.2.0 with `connectorConfiguration` in place of `sources` and `sourceGrant`, and IDs of documents, sections and questions use only letters, digits and `_.:/-`; see `docs/INPUTS.md`. Up to 13 further files of documents can be added. The server's own source reading and the unused snapshot hook are gone. A source outside the task is `source_not_supplied`.

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #1210: the isolation check runs the employee's tests on its installed wheel, and no longer repeats the server tests in the clean source copy.

- #984: `noExplicitAny` is an error; the existing `tests/employee-packet.test.ts` and `tests/fixtures/export-observations.ts` are listed as baseline exemptions to remove once typed. Existing complex functions are recorded in `maintainability-baseline.json`.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #692: align the HTTP example policy with current `conduct_market_research` and `analyze_competition` read tools, remove retired planning names and record policy r2. Compare the literal scope map with the configured public registry; keep review/record scopes distinct. Replace obsolete mandatory model-key environment samples with current private binding variables.

- HTML collection repair (#800): replace repeated backtracking regex passes with forward-only plaintext extraction. Bound malformed-input regression workers, respect quoted tags/raw text/nested exclusions, preserve Unicode and safe entities, and check the exported helper from the production archive. Keep source-size, encoding, rights and review boundaries.

- Research employee (#688): current source snapshots, exact UTF-8 citations, coverage/dates/duplicates/disagreements, installed native context/evaluation and separately enrolled private human review. Delete generic wrappers, inline shape-only evaluation and the server model-synthesis/output-path runtime; retain host collection and both source-bound tool purposes. Provisional synthetic qualification grants no professional, investment, publication or memory authority.

### Changed
- #709: preserve actual quoted findings, source/date/hash/byte provenance, separate unverified interpretation and disagreements, and explicit partial/deferred coverage. Model outages, invalid citations, stale sources and known secrets cannot create replacement facts. Bound collection bytes and keep retrieval time distinct from publication time.
- #709: both MCP tools return structured evidence objects with unknown confidence/strategy/threat; new JSON reports are owner-only and remain unreviewed. Run deterministic offline tests with a 90% package line-coverage gate and launch compiled JavaScript.
- #709: run the missing-credential model control from a static child fixture, passing its request as JSON data instead of generating executable code.

### Removed
- #709: fabricated default competitors/summaries/trends/price forecasts/recommendations, source-count confidence and invented source labels; tests that blessed these defaults or used fake keys for live provider requests.

### Added
- Split monolithic `src/index.ts` into focused domain modules under `src/tools/`: `market-research.ts` and `competitive-analysis.ts` (#369)
- #369 initially re-exported default helpers for tests; #709 removes the unsupported factories and retains the captured-source synthesis entry.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/research.ts`
