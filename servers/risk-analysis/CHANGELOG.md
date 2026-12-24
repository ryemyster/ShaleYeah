# Changelog — @shaleyeah/server-risk-analysis

## [Unreleased]

- #874, breaking: read every source through the shared connector runtime. The private binding is version 0.2.0: `connectorConfiguration` replaces `sources` and `sourceGrant`, and the unit of the scenarios is declared for `models.states.residualLoss`. [How to name the files](docs/INPUTS.md#name-the-three-files). Delete the snapshot hook `createRiskSnapshotHook`, which no launcher used.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #682: Replace unqualified category scores, fixed correlations, financial proxies and unseeded sampling with exact declared joint-state loss appraisal. Bind three operator JSON exports, explicit policy/coverage, current source rights and canonical unreviewed work; require installed qualification and exact enrolled human approval before one private record. Remove caller-selected writes and SDK-auth-as-job tests. Add generic/external MCP, source/archive/wheel and separate container controls, plus package-local TypeScript configuration.

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/risk-analysis.ts`
