# Changelog — @shaleyeah/server-reporter

## [Unreleased]

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #1116: the integration guide no longer names an old SDK version.

- #816: the content guard accepts a shared SDK model profile without a credential (a model server on the same machine). Checks for configured keys are unchanged.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #692: accept the SDK's single root migration guide in extraction archives after validating its package identity. Keep foreign documents, nested content, directory substitutions, links, private data, authoring paths and dataset drift rejected; require a passing baseline before fault controls.

- #722: keep the independently executed MCP fixture client in exported production dependencies and verify its import after development packages are removed, before separate container qualification.

- #722: pin the shared MCP 2026-07-28 profile and maintained client dependencies; preserve existing role/source/review behavior and migrate direct protocol fixtures and standalone checks.

### Changed

- #541: assemble reports from current authenticated reviewed work, preserve literal values/units/unknowns and reject conflicting or stale authority. Add private operator configuration, exact qualified human review and bounded release/replay. Delete fabricated confidence, recommendations, default synthesis and arbitrary caller paths.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/reporter.ts`
