# What the codes mean

An exception stops every schedule until the operator supplies a corrected source. A blocker concerns one option.

| Exception | Meaning |
| --- | --- |
| `project_mismatch`, `upstream_revision_mismatch` | A source belongs to another project or plan, or to another revision of the inventory, the forecast or the costs |
| `unverified_evidence`, `future_evidence`, `duplicate_evidence` | A source was not reviewed or attested, is dated after the plan, or stands there twice |
| `missing_required_evidence`, `missing_evidence` | A required document is missing, or a value names a document or section that is not there |
| `inventory_coverage`, `forecast_coverage` | The wells of the plan, the inventory and the forecast are not the same |
| `missing_budget`, `currency_mismatch` | There is no budget, or a rate or the budget has another currency |
| `unsupported_time_unit` | A duration is not in elapsed days |
| `unknown_predecessor`, `dependency_cycle` | An activity waits for one that does not exist, or activities wait for each other |
| `phase_coverage`, `activity_coverage`, `policy_coverage`, `invalid_priority` | An option leaves out or adds activities, phases or requirements, or its order of priority is not complete |
| `activity_inventory_or_demand`, `duplicate_activity_phase_or_question` | An activity names an unknown well or a resource twice, or an ID stands there twice |
| `missing_resource`, `duplicate_resource_set`, `duplicate_resource`, `invalid_resource_window`, `invalid_resource_booking` | The calendar of a rig or crew is missing, stands there twice or cannot be true |
| `missing_constraint`, `duplicate_constraint`, `unknown_constraint`, `invalid_constraint` | A permit or facility window is missing, stands there twice, is unknown or cannot be true |
| `missing_rate`, `duplicate_rate`, `rate_unit_mismatch`, `rate_scope_mismatch` | A quoted rate is missing, stands there twice, or does not fit its activity or unit |
| `missing_required_actual`, `duplicate_actual`, `unknown_actual_activity`, `actual_date_mismatch`, `actual_currency_mismatch`, `invalid_reported_percent`, `inconsistent_actual_report` | A required report is missing, or a report cannot be true for this date |
| `missing_or_duplicate_reported_metric`, `unknown_reported_metric`, `invalid_reported_metric` | A reported figure is missing, was not asked for or has the wrong form |
| `declared_conflict` | The operator declared that documents contradict each other |
| `missing_question_coverage`, `missing_evidence_citation` | The packet does not answer a question with a quote, or quotes nothing of a required document |

| Blocker of an option | Meaning |
| --- | --- |
| `constraint_or_predecessor_blocked` | A permit or facility is reported as blocked, or an earlier activity has no place |
| `no_feasible_slot` | The activity does not fit into the free rig time, the permit window or the horizon |
| `budget_exceeded` | The quoted total lies above the budget |

`invalid_inputs` and `planning_limit` are refusals of the whole task: a source does not have the agreed format, or holds
more than can be scheduled. Then there is no result at all.
