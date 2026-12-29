# What the reasons and codes mean

| Reason of a rule | Meaning |
| --- | --- |
| `observed_defects` | At least one row breaks the rule. `defects` names the places, at most a hundred, and `omittedDefects` counts the others |
| `comparison_observation_missing` | A value is empty, so this row was not compared. `noValueIn` names the file. It stands under `untestedRows` and is no defect |
| `required_comparison_or_key_missing` | Some rows could not be compared. No row that could be compared was wrong |
| `source_unavailable` | The file of the rule could not be read, or the task has no such file |
| `reference_unavailable` | The file to compare with could not be read, or has no rows |
| `no_observations` | The file has no rows |
| `unsupported_or_malformed_source` | The file is no table or record that the rules can check, or the rules do not say where its columns are |
| `not_the_approved_revision` | The file is not the one that the operator approved. Nothing in it was checked |
| `excluded_by_approved_profile` | The approved rules leave this rule out |

| Code of a refusal | Meaning |
| --- | --- |
| `no_result` | A disposition needs a result, and none is kept for this task yet. Run the rules |
| `unknown_result` | No kept result has this ID, for example because a character is missing. Without an ID it is the newest result |
| `revision_mismatch` | The rules or the files changed since the result. Run the rules again |
| `expired` | The time to read the result, or to review the disposition, is over. Run the rules again |
| `disposition_denied` | The owner's policy does not allow this action, this repair owner or this long. The message says what it allows |
| `exception_denied` | No exception is possible: a rule did not run, no rule failed, or the owner allows none for a critical defect |
