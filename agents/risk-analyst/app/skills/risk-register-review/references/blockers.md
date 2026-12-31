# Why an input is blocked

| Code | Meaning | What helps |
| --- | --- | --- |
| `stale_source`, `stale_evidence` | A source is older than the operator allows | A newer export |
| `evidence_revision_mismatch` | A risk names another version of a table than the one supplied | Correct the reference, or supply that version |
| `risk_reference_mismatch` | A scenario names a risk that the register does not have in this version | Correct one of them |
| `incomplete_probability_mass` | The weights of a model do not add up to its declared total | A complete model |
| `unit_horizon_mismatch`, `horizon_invalid` | Register, policy and models differ in currency or period, or the period ends before it starts | One currency and period |
| `unit_mismatch` | The currency of the losses is not declared, or is another one | Declare the unit of the source |
| `duplicate_identity`, `duplicate_model` | Two risks, states or models have the same name | A corrected export |
| `invalid_content` | A file does not have the agreed layout | A corrected export |
| `wrong_model_name` | No scenario model has this name. The refusal lists the declared ones | Call again with one of them |
| `source_not_supplied`, `source_binding_mismatch` | This source is not part of the task | Nothing, if the operator only names it. Otherwise, add it to the task |
| `revision_mismatch`, `configuration_changed` | A file or setting changed since it was registered | Register the new version |
| `access_denied`, `authority_denied`, `source_use_denied` | The right to read has ended or was never given | The owner of the data |

Only the operator can correct these. Do not suggest a value that would make a blocker go away.
