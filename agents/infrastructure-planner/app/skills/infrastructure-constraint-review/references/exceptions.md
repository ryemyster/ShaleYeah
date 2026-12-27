# What the exception codes mean

An exception stays until the operator supplies a corrected source. `ref` names what it concerns.

| Code | Meaning |
| --- | --- |
| `project_revision_mismatch`, `plan_revision_mismatch`, `source_scope_mismatch` | A source belongs to another project or plan, or to another revision |
| `missing_evidence`, `unverified_evidence` | A document or section is missing, or the operator has not attested it |
| `future_source`, `stale_source` | A source is dated after the plan, or is older than the policy allows |
| `missing_demand`, `missing_peak_demand`, `missing_demand_capacity` | A required demand is missing, has no peak, or an option has no capacity for it |
| `missing_capacity`, `unknown_available_capacity` | A capacity is missing, or nobody declared how much of it is free |
| `capacity_unit_mismatch` | Capacity and demand have another stream or unit. Nothing is converted |
| `conflicting_capacity` | More is declared as free than the equipment was built for |
| `unknown_crs`, `crs_mismatch`, `unknown_extent` | The site or a layer has no coordinate system or extent, or another system. Nothing is converted |
| `missing_layer`, `missing_layer_coverage` | A required map layer is missing, or does not cover the whole site |
| `missing_quote`, `missing_quote_quantity`, `missing_quote_rate`, `expired_quote` | A required quote is missing, incomplete or no longer valid |
| `cost_unit_mismatch`, `missing_budget` | A quote or the budget has another unit or currency, or there is no budget |
| `missing_requirement`, `unknown_requirement` | A required permit or right is missing from an option, or its state is unknown |
| `unresolved_conflict`, `conflict_revision_mismatch` | Sources contradict each other, or a conflict names a source that is not there |
| `duplicate_…` | The same ID stands there twice, so nobody can tell which one counts |
| `missing_question_coverage` | The packet has no quote from a document that a question requires |

`invalid_inputs` is a refusal of the whole task: a source does not have the agreed format. Then there is no result at all.
