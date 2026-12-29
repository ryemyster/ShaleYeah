# Changelog — @shaleyeah/server-drilling

## [Unreleased]

- #1183: the tools that calculate return each exact value as a decimal: `2438.4` and no longer `12192/5`. A small model had read such a fraction as 12,192. A value without an exact decimal, such as `1/3`, stays a fraction. Drafts and review packets keep the fractions.

- #1183: a refused draft names the answer that is meant, and the questions, documents and sections that exist. The codes are unchanged.

- #1229: a test that the name of a source file reaches no result. No behavior changes.

- #1222: the shapes of an ID, a text and an amount, and the common part of `read_drilling_inputs`, come from the SDK. No behavior changes.

- #1086: remove exports that nobody used, the package's own build script, the second run of the package check (`test:extraction`), `test:coverage`, which measured nothing, and the plain JavaScript client test that the installed package check repeats. The package and container checks are the shared ones.

- #918: each result says what its values do not show, such as `wellCost`: unknown, beside the total of the quoted lines. A rehearsal with a small model had taken one for the other.

- #922: an owner's policy may approve routine private packets, with limits, a daily maximum, a stop switch and an undo. Off by default. A packet with an exception or a question for the reviewer always waits for a person. See `docs/AUTONOMY.md`.

- #916: **breaking for other clients of Drilling.** `draft_drilling_packet` takes `summary` and `observations` with quoted words, and no longer a finished proposal with byte positions and hashes. `prepare_drilling_review` and `drilling_review_status` are `prepare_review` and `get_review_status`, as in the other servers. A refused tool returns `success: false` with a `blocker` and its code, and no longer throws. `read_drilling_evidence` names only the source that the section came from.

- #915: import a published table live, with `node dist/import-public-data.js`: wells of BSEE, the federal agency for offshore safety. The table stands beside the documents and changes no value.

- #914: read every source through the shared connector runtime. **Breaking for operators:** the private binding has version 0.2.0 with `connectorConfiguration` in place of `sources` and `sourceGrant`; see `docs/INPUTS.md`. Up to 13 tables of public records can be added. The server's own source reading and the unused snapshot hook are gone. A source outside the task is `source_not_supplied`.

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #1210: the isolation check runs the employee's tests on its installed wheel, and no longer repeats the server tests in the clean source copy.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

- #686: replace unsupported fixed program/cost/risk guesses and global LLM fallback exports with exact operator-file design/evidence/constraint inputs, unit/datums, quoted-cost/schedule arithmetic and hazard/offset coverage. Add original UTF-8 citations, current source rights, enrolled exact engineer review and installed qualification before idempotent private recording. Build a clean compiled entry and independent source/production archive controls; no operational authority.

## [0.2.0] — 2026-06-10

### Added
- Split monolithic `index.ts` into 3 focused domain modules: `src/tools/program.ts`, `src/tools/costs.ts`, `src/tools/risks.ts` (#374)
- Added `estimate_well_costs` MCP tool — drilling/completion/facilities cost breakdown by well type and depth
- Added `assess_drilling_risks` MCP tool — geological, operational, and environmental risk scoring with mitigations
- Added `tests/tools.test.ts` with 30 unit tests covering domain logic (no API key required)
- Backward-compat shims: `deriveDefaultDrillingInterpretation` and `synthesizeDrillingAnalysisWithLLM` preserved

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/drilling.ts`
