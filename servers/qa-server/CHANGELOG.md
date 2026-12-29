# Changelog — @shaleyeah/server-qa-server

## [Unreleased]

- #1187: **a result says more with a third of the text.** A comparison returns `observed`, `reference`, `difference`, `tolerance`, `overTolerance` and `unit`, and each place names its `wellId`. A row that could not be checked stands under `untestedRows` and no longer among the defects, and `noValueIn` names the source without a value. **Breaking for other clients of QA:** a comparison has `reference` in place of `expected`, `results[].evidence` is `evidenceIds`, `profile` stands once at the top, and `work`, `review` and `reviewStatus` are gone from a result and from the inputs: a small model read them as the state of a review. A result ID that nobody kept is `unknown_result` and no longer `access_denied`. `generate_quality_report` runs the rules if there is no result yet. A disposition names the `unsupportedNumbers` of its reason: numbers that stand in no result.

- #1090: **removed for other clients of QA:** `triage_quality_result`, which asked a second model for a note about a result, and `get_qa_status`, which returned a fixed text. Also gone are the package's own build, qualification and container scripts, its separate CI job and `pnpm qualify`: the 22 cases of that command are tests of the rules now. The package is called `@shaleyeah/server-qa-server`, like its folder. The package and container checks are the shared ones.

- #962: an owner's policy may approve routine private dispositions, with limits, a daily maximum, a stop switch and an undo. Off by default. An exception, a critical defect and a rule that did not run always wait for a person. See `docs/AUTONOMY.md`.

- #958: `read_quality_inputs` shows the rules, the files and what the owner allows before anything is checked. A result says what it does not show: `dataIsRight` is always `unknown`. A refused disposition says what the policy allows.

- #956: **breaking for other clients of QA.** `run_quality_tests` and `generate_quality_report` take the `taskRef`, and no longer the reference of the rules. `draft_disposition` takes `action`, `reason` and `repairOwner`; without a `resultRef` it is about the newest result, and without `expiresAt` it lasts as long as the policy allows. A refused tool returns `success: false` with a `blocker` and its code, and no longer throws.

- #955: check `csv` tables, whose columns the rules describe. Import published wells live, with `node dist/import-public-data.js`, and use them as the reference of a rule. A depth that the agency withholds is unknown.

- #954: read every source through the shared connector runtime, also the rules and the disposition policy. **Breaking for operators:** the private binding has version 0.2.0 with `connectorConfiguration` in place of `profile`, `grant`, `sources` and `dispositionPolicy`; see `docs/INPUTS.md`. The scopes are `qa:read`, `qa:review`, `qa:record` and `source:read`. A file that is missing, changed or broken is part of the result, and a missing right stops the work. A result that was kept before cannot be read by this version.

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #1116: the integration guide no longer names an old SDK version.

- #816: the content guard accepts a shared SDK model profile without a credential (a model server on the same machine). Checks for configured keys are unchanged.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #542: wire observed reports into a separate exact human disposition workflow and context metadata authority; installable qualification binds the packet, protected operator CLI stays outside MCP tools, and recorded failures remain immutable. Reject self approval, policy/source changes, expiry and post-timeout preparation. Correct canonical unknown finding evidence links so actual UNTESTED/ERROR reports preserve their reasons instead of failing record validation; rule algorithms and counts are unchanged.
- Export the required independent protocol client explicitly and check its syntax before accepting a bundle. Native provider controls also resume the actual retained owner review, execute once, and preserve the original failure.

- #722: keep the independently executed MCP fixture client in exported production dependencies and verify its import after development packages are removed, before separate container qualification.

- #722: pin the shared MCP 2026-07-28 profile and maintained client dependencies; preserve existing role/source/review behavior and migrate direct protocol fixtures and standalone checks.

### Changed

- #716: deterministic completeness, correctness, units, identity, duplication,
  freshness, provenance and contradiction checks on declared normalized and
  canonical-work profiles; located defects, partial/untested/error states,
  measured denominators and bounded detail.
- Recheck current task, approved profile hash, source byte/revision/projection,
  recipient read/export rights and secret policy; immutable scoped private
  SQLite artifacts retain original expiry and survive restart.
- Reports consume exact recorded results. Optional configured native-model
  triage stays unreviewed and cannot waive, repair, approve or change a verdict.
- The independent build invokes its declared local compiler directly, preserving
  npm-installed archives rather than triggering a pnpm reinstall. A compiler
  regression covers execution with no package manager available.
- Package-owned build/settings, declared dependencies, synthetic 22-case
  scorecards, actual generic HTTP/stdio controls, independent source/archive
  verification and installed non-root Node container CI.

### Removed

- Threshold-only PASS fallback, target-count coverage estimates, verdict-derived
  100% passRate, fixed confidence, fuzzy identity, arbitrary output paths and
  unobserved report assessment claims.
- Displaced validation/reporting helpers and tests rewarding fabricated success.
  QA TypeScript employee migration and its private wrapper remain owned by #542.

## [0.2.0] — 2026-06-10

### Added
- Split monolithic `src/index.ts` into 2 focused domain modules in `src/tools/` (#411)
  - `validation.ts` — `QAValidationResult`, `deriveDefaultQAResult`, `synthesizeQAValidationWithLLM`
  - `reporting.ts` — `QAReport`, `deriveQualityReport` (extracted from `generate_quality_report` handler)
- Created `tests/tools.test.ts` with 23 domain logic tests (no API key required)
- `src/index.ts` is now a thin facade — preserved all backward-compat exports for existing tests
- Clarified doc intent: QA server validates O&G analysis outputs (peer review of deal analysis), not runtime software monitoring

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/qa-server.ts`
