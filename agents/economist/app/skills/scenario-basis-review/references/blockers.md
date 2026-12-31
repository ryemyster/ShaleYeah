# Why an input is blocked

| Code | Meaning | What helps |
| --- | --- | --- |
| `stale_source`, `stale_evidence` | A source is older than the operator allows | A newer export |
| `stale_price_basis` | The price deck is older than the operator allows | A newer deck |
| `price_source_mismatch` | The deck's date is not the date that the scenario declares | Correct one of them |
| `ownership_mismatch` | The interests in the ownership file differ from the scenario, or a row is missing | Correct one of them |
| `unit_mismatch` | The currency of the cash flows is not declared, or is another one | Declare the unit of the source |
| `scenario_input_missing` | A scenario has no rows, fewer than two, or rows of another revision | The right export |
| `wrong_scenario_name` | No scenario has this name. The refusal lists the declared ones | Call again with one of them |
| `period_mismatch` | A period is missing, or the first one is not zero | A complete export |
| `invalid_cash_flow_rows` | A value is empty or not a number | A corrected export |
| `unknown_scenario` | The file has rows of a scenario that was not declared | Declare it, or remove the rows |
| `scenario_basis_mismatch` | The scenarios differ in currency, period, start date, or nominal and real money | Compare scenarios with one basis |
| `basis_source_missing`, `source_not_supplied`, `source_binding_mismatch` | The scenario names a source that is not in the task | Add the source to the task |
| `revision_mismatch`, `configuration_changed` | A file or setting changed since it was registered | Register the new version |
| `access_denied`, `authority_denied`, `source_use_denied` | The right to read has ended or was never given | The owner of the data |

Only the operator can correct these. Do not suggest a value that would make a blocker go away.
