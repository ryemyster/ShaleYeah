# Changelog — @shaleyeah/server-qa

## [Unreleased]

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
