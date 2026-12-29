# Changelog — @shaleyeah/server-infrastructure

## [Unreleased]

- #974: the shapes of a document, a quoted answer and its proposal come from the SDK, where Decision uses them too. No behavior changes.

- #1183: the tools that calculate return each exact value as a decimal: `2438.4` and no longer `12192/5`. A small model had read such a fraction as 12,192. A value without an exact decimal, such as `1/3`, stays a fraction. Drafts and review packets keep the fractions.

- #1183: a refused draft names the answer that is meant, and the questions, documents and sections that exist. The codes are unchanged.

- #1229: a test that the name of a source file reaches no result. No behavior changes.

- #1227: `read_infrastructure_inputs` says that a public pipeline is linked to no option (`publicRecordsMeaning`). A small model had linked them by a name that looked alike.

- #1088: remove exports that nobody used, the package's own build script, the second run of the package check (`test:extraction`), `test:coverage`, which measured nothing, and the plain JavaScript client test that the installed package check repeats. The package and container checks are the shared ones.

- #938: each result says what its values do not show, such as `contracted`: unknown, beside the available capacity. A rehearsal with a small model had taken one for the other.

- #942: an owner's policy may approve routine private packets, with limits, a daily maximum, a stop switch and an undo. Off by default. A packet with an open requirement always waits for a person. See `docs/AUTONOMY.md`.

- #936: **breaking for other clients of Infrastructure.** `draft_infrastructure_packet` takes `summary` and `observations` with quoted words, and no longer a finished proposal with byte positions and hashes. `prepare_infrastructure_review` and `infrastructure_review_status` are `prepare_review` and `get_review_status`, as in the other servers. A refused tool returns `success: false` with a `blocker` and its code, and no longer throws. `read_infrastructure_evidence` names only the source that the section came from.

- #935: import a published table live, with `node dist/import-public-data.js`: pipeline segments of BSEE, the federal agency for offshore safety. The table stands beside the documents and changes no value.

- #934: read every source through the shared connector runtime. **Breaking for operators:** the private binding has version 0.2.0 with `connectorConfiguration` in place of `sources` and `sourceGrant`; see `docs/INPUTS.md`. Up to 13 tables of public records can be added. The server's own source reading and the unused snapshot hook are gone. A source outside the task is `source_not_supplied`.

- #1219: the isolation check installs every library in the version of the lock file, also the indirect ones.

- #1210: the isolation check runs the employee's tests on its installed wheel, and no longer repeats the server tests in the clean source copy.

- #810 (approved within #693): replace the invalid launcher denial event with the existing `blocked` status and `errorCode: access_denied`. Require actual installed HTTP 401/403 audit and required-sink 503 controls; preserve credentials, scopes, source rights and human review.

### #689

- Add source-bound native Infrastructure work with exact capacity/unit, declared map coverage, quoted costs and source requirement reconciliation.
- Reuse installed provider/context/evaluation/source/review components, current rights and separate enrolled exact private review.
- Replace source-free heuristics, the second model runtime, generic dispatch and inline shape-only evaluation; build clean independent artifacts.
- Add provisional frozen 41-case qualification, actual returned native output and source/wheel/archive verification. Technical fixtures grant no professional authority.

### Added

- **Step A: Tier 1 server modularization** (#375) — Split monolithic `src/index.ts` (single `plan_infrastructure` tool) into four focused domain modules under `src/tools/`:
  - `pipeline.ts` — gathering/transmission routing, `derivePipelinePlan()`, `synthesizePipelinePlanWithLLM()`
  - `facilities.ts` — battery/separator/compressor/SWD sizing, `deriveFacilitySizing()`, `synthesizeFacilitySizingWithLLM()`
  - `cost-estimation.ts` — CAPEX with contingency, `deriveInfrastructureCostEstimate()`, `synthesizeCostEstimateWithLLM()`
  - `compliance.ts` — permits and approval timeline, `deriveComplianceAssessment()`, `synthesizeComplianceAssessmentWithLLM()`
- **Four MCP tools** replace the single `plan_infrastructure`: `plan_pipeline`, `size_facilities`, `estimate_costs`, `assess_compliance`
- `tests/tools.test.ts` — 28 tests covering domain math (gathering miles, facility ratios, CAPEX benchmarks, compliance risk)

## [0.1.0] — 2026-06-04

### Added
- Initial package extraction from monorepo conversion (#385)
- Migrated from `src/servers/infrastructure.ts`
