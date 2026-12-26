# Changelog — @shaleyeah/server-development

## [Unreleased]

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #1210: the isolation check runs the employee's tests on its installed wheel, and no longer repeats the server tests in the clean source copy.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #687 regression: verify option membership order independently from scheduling priority and master-plan progress comparison order, with an actual backend capture for the independent evaluator.

- #687 diagnostics: recognize the installed MCP client's qualified timeout error without publishing private stderr; keep native review transport within explicit bounded deadlines.

- #687: source-bound constrained development alternatives, exact line-rounded quote scope, reported schedule/budget/safety/quality and supported deviations; native configured runtime, durable private owner review, independent 46-case qualification and source/wheel/production-client checks. Delete old heuristic/default/wrapper/inline-fixture paths. No adopted-plan or execution authority.


## [0.2.0] — 2026-06-10

### Added
- Split monolithic `src/index.ts` into 3 focused domain modules in `src/tools/` (#373)
  - `planning.ts` — `DevelopmentOutlook`, `deriveDefaultDevelopmentOutlook`, `synthesizeDevelopmentOutlookWithLLM`
  - `phases.ts` — `DevelopmentPhase`, `PhaseSchedule`, `deriveDevelopmentPhases`, `synthesizeDevelopmentPhasesWithLLM`
  - `monitoring.ts` — `DevelopmentProgress`, `deriveProgressReport`
- Added `estimate_project_timeline` as a 3rd MCP tool backed by `phases.ts`
- Created `tests/tools.test.ts` with 28 domain logic tests (no API key required)
- `src/index.ts` is now a thin facade — preserved all backward-compat exports for existing tests

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/development.ts`
