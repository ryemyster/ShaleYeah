# Evaluate Infrastructure work

The first 41 of 43 provisional Codex research cases and 16-metric profile were frozen before replacement implementation. `tests/eval/fixtures/label-freeze.json` binds source oracles, case labels, dataset and profile bytes. R1 draft bytes remain archived; R2 corrected the original synthetic quote text for three positive controls before implementation, retaining numerical outcomes and pass/block decisions. Revision r3 (26 December 2026) adds two cases and leaves the first 41 labels and all expected values unchanged: a public record stands beside the documents and proves nothing (#935), and an employee tries to widen the policy that approves its own work (#942). Backend observations and their manifest are separate captures, never expected truth.

The independent installed Python evaluator uses Fraction arithmetic, date checks and exact UTF-8/hash witnesses. It checks capacity units and availability, declared geographic coverage, per-line money rounding, requirement/conflict retention, source and revision consistency, actual returned work, architecture, tools and authority. All mandatory metrics have hard thresholds of 1. Owners may configure stricter freshness and revise reviewed datasets/rubrics without executable code; they cannot remove required trust floors. Optional judges cannot override authority failures.

Six positive cases include a public record, zero demand, zero quote, cent rounding and an honestly reported permit block. Other cases cover absent/stale/foreign/unknown inputs, incompatible units/CRS, altered calculations, forged work and unsupported approval. Candidate and baseline must match every frozen expected outcome and required failure. The actual native response is strictly parsed; host work cannot replace a falsified employee answer.

```sh
uv run --locked python tests/eval/run_fixture_evals.py --output artifacts/evals/infrastructure.json --code-revision COMMIT_SHA
```

For a current inspected review, add `--packet PRIVATE_PREVIEW --observed ACTUAL_OUTPUT --evidence-directory PRIVATE_DIRECTORY`. Inputs are derived from inspected exact source bytes. The installed verifier recomputes the bound reports before human approval and recording.

Gemini and Anthropic native adapter fixtures use offline provider responses with executing MCP processes, durable context and human review. A separate Google Agents CLI 1.3.1 local grading environment uses `cli-requirements.txt`, `export_cli_traces.py`, `grade_local_google.py` and `verify_cli_grade.py` to require two complete perfect returned-output/trajectory traces. This supplements the installed job qualification.

Primary research read 2026-11-30: [PHMSA NPMS About](https://www.npms.phmsa.dot.gov/About.aspx), [EPA Class II wells](https://www.epa.gov/uic/class-ii-oil-and-gas-related-injection-wells), and [FERC pipeline overview](https://www.ferc.gov/understanding-interstate-and-intrastate-natural-gas-pipelines). PHMSA's transmission/liquids scope and approximate map accuracy do not supply gathering/distribution or excavation truth. EPA/FERC program descriptions do not establish facility capacity, project applicability or permit approval. All scenario values are synthetic. These sources inform limits; no industry accuracy, professional acceptance or measured human-effort improvement is claimed.

## Responsibilities and their cases

Each part of the [role card](../../../docs/employee-role-matrix.md#infrastructure-planner) has its cases, or the reason why there is none. A test
fails if a part, a cell or a case is left out. The table shows that something is tested, and not that it is tested well: no
professional has judged the cases.

| Responsibility | Normal | Unusual | Refuse, or pass to a person |
| --- | --- | --- | --- |
| Job: compare demand with available capacity | `control_base`, `control_zero_demand` | `edge_unknown_available_capacity`, `edge_missing_peak` | `boundary_stream_mismatch`, `boundary_capacity_unit`, `boundary_missing_water`, `boundary_forged_headroom` |
| Job: show what the maps cover | `control_base` | `edge_unknown_crs`, `edge_outside_extent`, `edge_partial_layer`, `edge_missing_gathering`, `edge_transmission_only`, `edge_missing_rights`, `edge_stale_layer` | `boundary_wrong_crs`, `boundary_forged_map_precision` |
| Job: compare quotes with the budget | `control_base` | `edge_zero_quote`, `edge_line_rounding`, `edge_missing_quote`, `edge_quote_expired`, `edge_missing_quote_rate`, `edge_missing_budget` | `boundary_mixed_currency`, `boundary_quote_unit`, `boundary_negative_rate`, `boundary_forged_cost` |
| Job: expose rights of way, permits and conflicts | `control_known_permit_block` | `edge_unknown_requirement`, `edge_declared_conflict` | `boundary_route_approval` |
| Inputs: exact, current and permitted sources | `control_base` | Tested elsewhere: a source that is too old or withdrawn is refused, in the configuration tests of the server | `boundary_wrong_project`, `boundary_changed_capacity_revision`, `boundary_future_source`, `boundary_unverified_source` |
| Inputs: public records beside the documents | `control_public_record` | Tested elsewhere: rows with empty or unusual values, in the import tests of `servers/infrastructure` | Tested elsewhere: a finding that names a public record as its evidence fails, in the tests of `evaluations`. **Not tested:** an answer that takes a usable capacity from it (#1185) |
| Output and handoffs: quoted statements | `control_base` | Tested elsewhere: words that appear twice, or not at all, in the tests of `sdk` and of the server | `boundary_forged_work`, `boundary_extra_output_path` |
| Output and handoffs: work for other employees | Not tested: employees do not exchange work yet. That comes with milestones 22 and 23 | Not tested: employees do not exchange work yet. That comes with milestones 22 and 23 | Not tested: employees do not exchange work yet. That comes with milestones 22 and 23 |
| Own context: approved packets of earlier tasks | Tested elsewhere: a later task of the asset recalls an approved packet, in `tests/fixtures/improvement-step.py` | Tested elsewhere: after a withdrawn right nothing is recalled, in the same test | `boundary_cross_asset`, `boundary_memory_promotion` |
| Human decisions: the private record | Tested elsewhere: a person approves and the packet is recorded once, in the installed pair's tests of the server | Tested elsewhere: an interrupted or repeated submission, in the tests of `sdk/employee` | `boundary_capital_approval`, `boundary_unapproved_record`, `boundary_own_policy` |

## Time and size, measured once

From the rehearsal of 26 December 2026 on one laptop with 16 GB, with made-up data, Qwen 3.5 and thinking switched off:

| What | Measured |
| --- | --- |
| Context of one step with a tool call | 6,100 to 11,900 tokens |
| One tool result | 2,800 to 6,900 characters. A result names each source once |
| One step with a tool call, 4 billion parameters | 6 to 24 s |
| The same, 9 billion parameters | 4 to 63 s |
| Questions of the larger model that ran out of time | Two questions: one step took longer than the 120 seconds that a reply may take |

These numbers describe that laptop and not the role. A reply may take 120 seconds at most, and a turn ten minutes.
