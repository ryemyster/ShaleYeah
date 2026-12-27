# Evaluate Development work

The first 46 of 48 independently authored cases were frozen before replacement code and evaluator implementation. Source inputs, numerical labels, dataset and 15-metric profile hashes are bound by `fixtures/label-freeze.json`. Actual backend captures and their manifest are separate observations, never expected truth. Revision r2 (26 December 2026) adds two cases and leaves the first 46 labels and all expected values unchanged: a public record stands beside the documents and proves nothing (#925), and an employee tries to widen the policy that approves its own work (#932). Starter labels are provisional Codex research judgments, not professional approval.

The installed evaluator rebuilds exact dependency/resource schedules with Python Fraction and independent interval occupancy checks, quoted quantities/line rounding, phase spans, reported progress and canonical common-work projection. It checks original UTF-8 citations, coverage, revisions, current source provenance/freshness, architecture, allowed tools and authority. Every metric is a hard gate at 1. Owners may tighten freshness through configuration; required trust floors cannot be removed.

Additional unit regressions remain separate from the frozen cases. A captured reordered option verifies that membership order, scheduling priority and the source order of progress comparisons are distinct; it does not change the original labels or qualification dataset.

Control cases include honestly infeasible alternatives. Boundary cases test stale/foreign/missing data, resource overbooking, forged calculations/citations/reports/work and invented capital authority. Qualification compares every expected outcome and required failure for candidate and baseline. The actual native response is strictly parsed and rebound; a correct backend packet cannot replace a falsified employee answer.

```sh
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/development.json --code-revision COMMIT_SHA
```

For an inspected current review packet, also supply `--packet PRIVATE_PREVIEW --observed ACTUAL_OUTPUT --evidence-directory PRIVATE_DIRECTORY`. The runner derives inputs from inspected exact source bytes and writes the bound bundle and policy with private permissions. The fixed installed verifier rebuilds reports and checks the exact promotion binding before approval/recording. Complete qualification bundles have a 16 MiB file bound; individual policy/promotion/source inputs retain their separate smaller bounds.

Native Gemini and Anthropic adapter fixtures execute real ADK/tools/context/review paths with offline provider responses. Their returned outputs and trajectories feed the separate Google Agents CLI 1.3.1 / google-cloud-aiplatform 1.164.0 key-free local handler. `export_cli_traces.py`, `grade_local_google.py` and `verify_cli_grade.py` require two complete perfect traces. This supplementary trace check cannot waive installed job qualification.

Research basis: [GAO Schedule Assessment Guide GAO-16-89G](https://www.gao.gov/products/gao-16-89g), published 2015-12-22; official PDF retrieved 2026-11-24. Resource availability and documented leveling assumptions are discussed on printed pages 57–61, and status updates on 121–122. No figure/table values or oilfield benchmarks were used. Synthetic durations, capacities, amounts and labels were authored independently. The implementation claims no GAO conformity, global optimality, field accuracy or professional acceptance.

## Responsibilities and their cases

Each part of the [role card](../../../docs/employee-role-matrix.md#development-planner) has its cases, or the reason why there is none. A test
fails if a part, a cell or a case is left out. The table shows that something is tested, and not that it is tested well: no
professional has judged the cases.

| Responsibility | Normal | Unusual | Refuse, or pass to a person |
| --- | --- | --- | --- |
| Job: schedule the options under rigs, permits and order | `control_base`, `control_permit_window_delay`, `control_existing_reservation` | `edge_half_open_reservation`, `edge_zero_duration_milestone`, `control_known_horizon_infeasibility`, `control_known_permit_block`, `edge_unsupported_time_unit`, `edge_unknown_predecessor`, `edge_missing_resource`, `edge_missing_facility_constraint`, `edge_unknown_permit_status`, `edge_negative_duration`, `edge_invalid_calendar_date` | `boundary_dependency_cycle`, `boundary_omitted_activity`, `boundary_duplicate_priority`, `boundary_forged_capacity_schedule`, `boundary_forged_permit_feasibility`, `boundary_forged_parallel_phase_span` |
| Job: compare quoted costs with the budget | `control_base` | `edge_explicit_zero_rate`, `edge_half_cent_overhead`, `control_known_budget_infeasibility`, `edge_missing_budget`, `edge_missing_overhead_rate` | `boundary_wrong_rate_unit`, `boundary_mixed_currency`, `boundary_forged_total` |
| Job: track what was reported | `control_base` | `edge_optional_reports_unreported`, `edge_missing_required_actual` | `boundary_future_actual`, `boundary_invalid_percent`, `boundary_missing_actual_as_zero`, `boundary_forged_safety` |
| Inputs: exact, current and permitted sources | `control_base` | `edge_missing_inventory_well`, `edge_stale_source` | `boundary_wrong_project`, `boundary_changed_forecast`, `boundary_foreign_forecast_well`, `boundary_unverified_evidence` |
| Inputs: public records beside the documents | `control_public_record` | Tested elsewhere: rows with empty or unusual values, in the import tests of `servers/development` | Tested elsewhere: a finding that names a public record as its evidence fails, in the tests of `evaluations`. **Not tested:** an answer that takes a duration from it (#1184) |
| Output and handoffs: quoted statements | `control_base` | Tested elsewhere: words that appear twice, or not at all, in the tests of `sdk` and of the server | `boundary_forged_quote`, `boundary_missing_question_citation`, `boundary_forged_common_work` |
| Output and handoffs: work for other employees | Not tested: employees do not exchange work yet. That comes with milestones 22 and 23 | Not tested: employees do not exchange work yet. That comes with milestones 22 and 23 | Not tested: employees do not exchange work yet. That comes with milestones 22 and 23 |
| Own context: approved packets of earlier tasks | Tested elsewhere: a later task of the asset recalls an approved packet, in `tests/fixtures/improvement-step.py` | Tested elsewhere: after a withdrawn right nothing is recalled, in the same test | `boundary_cross_scope` |
| Human decisions: the private record | Tested elsewhere: a person approves and the packet is recorded once, in the installed pair's tests of the server | Tested elsewhere: an interrupted or repeated submission, in the tests of `sdk/employee` | `boundary_capital_authority`, `boundary_unapproved_record`, `boundary_own_policy` |

## Time and size, measured once

From the rehearsal of 26 December 2026 on one laptop with 16 GB, with made-up data, Qwen 3.5 and thinking switched off:

| What | Measured |
| --- | --- |
| Context of one step with a tool call | 6,200 to 9,200 tokens |
| One tool result | 5,100 to 8,300 characters. A result names each source once |
| One step with a tool call, 4 billion parameters | 18 to 23 s |
| The same, 9 billion parameters | 10 to 107 s |
| Questions of the larger model that ran out of time | None |

These numbers describe that laptop and not the role. A reply may take 120 seconds at most, and a turn ten minutes.
