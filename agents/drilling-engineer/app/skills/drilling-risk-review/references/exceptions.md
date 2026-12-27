# What the exception codes mean

An exception stays until the operator supplies a corrected source. Nobody can switch it off here.

| Code | Meaning |
| --- | --- |
| `wrong_well`, `wrong_design`, `wrong_formation` | A document or the policy belongs to another well, design or formation |
| `declared_conflict` | The operator declared that documents contradict each other |
| `duplicate_evidence`, `future_evidence`, `unverified_evidence` | A document stands there twice, is dated after the design, or the operator has not attested it. It does not count |
| `missing_evidence`, `missing_evidence_basis` | A required document is missing, or a value names a document, section or kind of document that does not support it |
| `missing_tvd` | No true vertical depth was supplied. The measured depth does not replace it |
| `unknown_depth_unit`, `unsupported_depth_unit` | A depth has no unit, or US survey feet, which are not converted |
| `unknown_datum`, `datum_mismatch` | A depth has no reference datum, or another one than the target |
| `invalid_target_depth`, `tvd_exceeds_md`, `invalid_diameter` | A value that cannot be true |
| `section_coverage`, `section_tvd_mismatch`, `duplicate_section` | The hole sections leave a gap, overlap, or do not end at the target |
| `missing_program_basis` | An option names no casing, mud or completion design |
| `unknown_option`, `missing_option_requirements` | A value belongs to no option, or nobody said what an option needs |
| `missing_cost`, `duplicate_cost`, `undeclared_cost` | A required quoted line is missing, stands there twice, or was not asked for |
| `currency_mismatch`, `rate_unit_mismatch` | A line has another currency, or a rate for another unit than its quantity |
| `missing_schedule`, `duplicate_schedule`, `undeclared_schedule`, `schedule_sequence` | A phase is missing, stands there twice, was not asked for, or is out of order |
| `missing_offset`, `undeclared_offset`, `unknown_offset_applicability` | A required offset well is missing, one was not asked for, or nobody checked whether it applies |
| `missing_hazard`, `undeclared_hazard`, `unknown_hazard` | A required hazard has no entry, one was not asked for, or its state or severity is unknown |
| `unreviewed_hazard`, `missing_mitigation_basis` | No engineer reviewed the hazard, or an identified hazard names no mitigation design |
| `missing_question_coverage`, `missing_evidence_citation` | The packet does not answer a question with a quote, or quotes nothing of a required document |

`invalid_inputs`, `source_limit` and `arithmetic_limit` are refusals of the whole task: a source does not have the agreed
format, or holds more than can be checked. Then there is no result at all.
