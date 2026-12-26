# Changelog — @shaleyeah/server-infrastructure

## [Unreleased]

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
