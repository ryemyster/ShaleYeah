# Changelog — @shaleyeah/server-development

## [Unreleased]

- #1183: the tools that calculate return each exact value as a decimal: `2438.4` and no longer `12192/5`. A small model had read such a fraction as 12,192. A value without an exact decimal, such as `1/3`, stays a fraction. Drafts and review packets keep the fractions.

- #1183: a refused draft names the answer that is meant, and the questions, documents and sections that exist. The codes are unchanged.

- #1229: a test that the name of a source file reaches no result. No behavior changes.

- #1227: a start and a finish carry their calendar date (`startDate`, `finishDate`), with `dateMeaning`. A small model had worked out a wrong one from the number of days. The packet that a person reviews is unchanged.

- #1087: remove exports that nobody used, the package's own build script, the second run of the package check (`test:extraction`), `test:coverage`, which measured nothing, and the plain JavaScript client test that the installed package check repeats. The package and container checks are the shared ones.

- #928: each result says what its values do not show, such as `bestPlan`: unknown, beside the options. A rehearsal with a small model had taken one for the other.

- #932: an owner's policy may approve routine private packets, with limits, a daily maximum, a stop switch and an undo. Off by default. A packet with an exception or a question for the reviewer always waits for a person. See `docs/AUTONOMY.md`.

- #926: **breaking for other clients of Development.** `draft_development_packet` takes `summary` and `observations` with quoted words, and no longer a finished proposal with byte positions and hashes. `prepare_development_review` and `development_review_status` are `prepare_review` and `get_review_status`, as in the other servers. A refused tool returns `success: false` with a `blocker` and its code, and no longer throws. `read_development_evidence` names only the source that the section came from.

- #925: import a published table live, with `node dist/import-public-data.js`: plan submittals and their decision dates of BSEE, the federal agency for offshore safety. The table stands beside the documents and changes no value.

- #924: read every source through the shared connector runtime. **Breaking for operators:** the private binding has version 0.2.0 with `connectorConfiguration` in place of `sources` and `sourceGrant`; see `docs/INPUTS.md`. Up to 13 tables of public records can be added. The server's own source reading and the unused snapshot hook are gone. A source outside the task is `source_not_supplied`.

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
