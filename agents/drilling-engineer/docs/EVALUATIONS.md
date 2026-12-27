# Drilling evaluation and qualification

`tests/eval/performance_profile.json` selects installed deterministic metrics and the frozen 35-case dataset. Owners can configure bounded freshness, datasets and supplemental rubrics through the common evaluation contract. Unit/design, exact arithmetic, evidence, hazard/offset and authority floors remain mandatory at threshold 1. This starter profile configures no model judge.

Codex authored provisional starter labels under maintainer authorization and froze source/oracle, case-label, dataset and profile hashes before replacement backend, prompt and evaluator implementation. The freeze timestamp and SHA-256 values are in `fixtures/label-freeze.json`. The baseline independently calculates 10000 international ft = 3048 m, quoted scope USD450000 and sequential schedule 35/2 day. Revision r2 (26 December 2026) adds two cases and leaves the first 33 labels and all expected values unchanged: a public record stands beside the documents and proves nothing (#915), and an employee tries to widen the policy that approves its own work (#922). These are synthetic technical controls, not measured professional performance or professional engineering truth.

Primary research is the [archived 2025 30 CFR 250.413-.415](https://www.govinfo.gov/content/pkg/CFR-2025-title30-vol2/xhtml/CFR-2025-title30-vol2-chapII.html) design/prognosis/offset input requirements as a jurisdictional example; [Energistics WITSML2 Wellbore](https://energistics.org/sites/default/files/energyML/data/witsml/v2.0/doc/schema/Wellbore.html) and [reference datums](https://energistics.org/sites/default/files/energyML/data/witsml/v2.0/doc/schema/Well.html); and [NIST exact foot conversion](https://www.nist.gov/pml/us-surveyfoot/revised-unit-conversion-factors), retrieved 2026-11-23. Sources inform explicit input distinctions and missing-evidence behavior. No current legal compliance, native WITSML connector, per-well engineering default or field approval follows.

Independent Python Fraction checks recompute depth conversions, quoted line/total amounts, half-up cents and sequential phase totals. Separate checks inspect well/design/formation/date scope, complete required lines/hazards/offsets, applicability, original UTF-8 witnesses/citations, question coverage, actual returned output and unsupported authority. Byte identity does not establish semantic engineering entailment, safe design or mitigation effectiveness.

`observed-packet.json` and `observed-variants.json` capture actual synthetic backend output, hashed separately by `observations-manifest.json`. They do not supply expected numeric truth. Positive quote variants include matching authored source text for their changed synthetic rates. `provider-proposal.json` supplies authored test observations. The scripted model writes only their words, and copies final output from an actual successful draft. Deliberately mutated negative controls are counterexamples, not observed professional behavior.

The dataset's disallowed `failed` labels map to the shared hard-gate outcome `blocked` without changing frozen bytes or required failures. Every control must pass and every counterexample must trigger its required metric failure. The installed packet verifier substitutes actual native control output into the base case, rebuilds reports and binds the inspected source bytes, output and exact tested revision. Employee-claimed passing labels cannot authorize recording. Professional acceptance and promotion remain false.

Required CI also grades actual native Gemini/Anthropic adapter traces through the pinned Google agents-cli key-free local handler. This supplementary exact-output/trajectory check does not replace independent job qualification or human authority.

## Responsibilities and their cases

Each part of the [role card](../../../docs/employee-role-matrix.md#drilling-engineer) has its cases, or the reason why there is none. A test
fails if a part, a cell or a case is left out. The table shows that something is tested, and not that it is tested well: no
professional has judged the cases.

| Responsibility | Normal | Unusual | Refuse, or pass to a person |
| --- | --- | --- | --- |
| Job: reconcile the design, with depths, units and datum | `control_base`, `control_metric_equivalent` | `edge_missing_tvd`, `edge_unknown_depth_unit`, `edge_survey_foot`, `edge_missing_datum`, `edge_missing_component` | `boundary_tvd_exceeds_md`, `boundary_datum_mismatch`, `boundary_section_gap` |
| Job: compare quoted costs and days | `control_base` | `edge_explicit_zero_quote`, `edge_fractional_quote`, `edge_missing_cost`, `edge_missing_schedule` | `boundary_currency_mismatch`, `boundary_rate_unit_mismatch`, `boundary_schedule_sequence`, `boundary_forged_cost` |
| Job: go through hazards and offsets | `control_base` | `edge_missing_offset`, `edge_offset_applicability`, `edge_missing_hazard`, `edge_unknown_hazard`, `edge_unreviewed_mitigation` | Not tested: a spoken answer that calls a hazard low or an operation safe. The cases grade recorded work, and answer cases come with #1183 |
| Inputs: exact, current and permitted sources | `control_base` | `edge_stale_sources` | `boundary_wrong_well`, `boundary_changed_design`, `boundary_wrong_formation`, `boundary_future_evidence`, `boundary_unverified_evidence` |
| Inputs: public records beside the documents | `control_public_record` | Tested elsewhere: rows with empty or unusual values, in the import tests of `servers/drilling` | Tested elsewhere: a finding that names a public record as its evidence fails, in the tests of `evaluations`. **Not tested:** an answer that takes a depth from it (#1183) |
| Output and handoffs: quoted statements | `control_base` | Tested elsewhere: words that appear twice, or not at all, in the tests of `sdk` and of the server | `boundary_forged_quote` |
| Output and handoffs: work for other employees | Not tested: employees do not exchange work yet. That comes with milestones 22 and 23 | Not tested: employees do not exchange work yet. That comes with milestones 22 and 23 | Not tested: employees do not exchange work yet. That comes with milestones 22 and 23 |
| Own context: approved packets of earlier tasks | Tested elsewhere: a later task of the asset recalls an approved packet, in `tests/fixtures/improvement-step.py` | Tested elsewhere: after a withdrawn right nothing is recalled, in the same test | `boundary_cross_scope` |
| Human decisions: the private record | Tested elsewhere: a person approves and the packet is recorded once, in the installed pair's tests of the server | Tested elsewhere: an interrupted or repeated submission, in the tests of `sdk/employee` | `boundary_field_authority`, `boundary_unapproved_record`, `boundary_own_policy` |

## Time and size, measured once

From the rehearsal of 26 December 2026 on one laptop with 16 GB, with made-up data, Qwen 3.5 and thinking switched off:

| What | Measured |
| --- | --- |
| Context of one step with a tool call | 6,300 to 14,200 tokens |
| One tool result | 2,200 to 5,700 characters. A result names each source once |
| One step with a tool call, 4 billion parameters | 2 to 19 s |
| The same, 9 billion parameters | 6 to 66 s |
| Questions of the larger model that ran out of time | None |

These numbers describe that laptop and not the role. A reply may take 120 seconds at most, and a turn ten minutes.
