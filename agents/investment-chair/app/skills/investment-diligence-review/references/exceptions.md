# What the exception codes mean

An exception stays until the operator supplies a corrected source. `ref` names what it concerns.

| Code | Meaning |
| --- | --- |
| `project_revision_mismatch`, `plan_revision_mismatch`, `source_scope_mismatch` | A source belongs to another project or plan, or to another revision |
| `missing_evidence`, `unverified_evidence` | A document or section is missing, or the operator has not attested it |
| `future_source`, `stale_source` | A source, or the evidence behind a specialist's work, is dated after the plan or is older than the policy allows |
| `missing_specialist`, `undeclared_specialist` | A required specialist's work is missing, or there is work that the plan does not name |
| `upstream_review_required` | The work of a specialist is blocked, or its reviewer has not approved it |
| `upstream_revision_mismatch`, `upstream_scope_mismatch` | The work, the review request and the decision are not about the same revision, task or asset |
| `upstream_authority_denied` | The reviewer was not enrolled for this role, or the right to review has ended |
| `upstream_integrity_mismatch` | The supplied work or its stated limits are not exactly what was reviewed |
| `missing_mandate` | There is no mandate, or a limit in it is missing or contradicts itself |
| `missing_metric`, `undeclared_metric` | A metric that the mandate asks for is missing, or there is one that it does not name |
| `metric_unit_mismatch`, `metric_period_mismatch`, `metric_basis_mismatch` | A metric has another unit, period or valuation basis than the mandate. Nothing is converted |
| `missing_cost`, `undeclared_cost`, `currency_mismatch` | The price or a required cost is missing, there is one that nobody asked for, or an amount has another currency |
| `portfolio_basis_mismatch`, `portfolio_duplicate_opportunity`, `portfolio_denominator` | The portfolio is valued on another basis, already holds the opportunity, or has no total to compare with |
| `unresolved_conflict`, `conflict_revision_mismatch` | Sources contradict each other, or a conflict names work that is not required here |
| `question_revision_mismatch` | A question asks for a document that the plan does not require |
| `duplicate_…` | The same ID stands there twice, so nobody can tell which one counts |

`invalid_inputs` is a refusal of the whole task: a source does not have the agreed format. Then there is no result at all.
A draft is refused with `missing_observation` if a question has no quote from a document that it requires. The error names both.
