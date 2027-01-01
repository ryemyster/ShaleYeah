# Why a call was refused

| Code | Meaning | What helps |
| --- | --- | --- |
| `wrong_instrument_name` | You named an instrument or section that does not exist. No document is missing | The names that the refusal lists |
| `wrong_question_name` | You named a question that the examination does not have | The names that the refusal lists |
| `quote_unavailable` | The words do not stand in the section like this | Copy them from `read_title_inputs` |
| `ambiguous_quote` | The words appear more than once | Longer words, or `occurrence` |
| `invalid_inputs`, `missing_source_section`, `invalid_content` | A file does not have the agreed layout | A corrected export from the operator |
| `stale_source` | A source is older than the operator allows | A newer export |
| `source_not_supplied`, `source_binding_mismatch` | This source is not part of the task | The operator adds it |
| `revision_mismatch` | The task, a file or a setting changed | Read the inputs again |
| `access_denied`, `source_use_denied` | The right to read has ended or was never given | The owner of the data |

An exception of the examination is no refused call. Its result says what it means. Only the operator can correct one, so do not
suggest a share or a date that would make it go away.
